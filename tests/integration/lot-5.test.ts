import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { piecesACommander } from "@/lib/services/a-commander";
import { marquerPreparation, piecesAPreparer } from "@/lib/services/a-preparer";
import { avoirsDisponibles, creerAvoir, lignesAvoirables, utiliserAvoir } from "@/lib/services/avoirs";
import { commanderLigne, creerBonCommande, listerPiecesACommander, modifierBonCommande, recevoirLigne, supprimerLigneCommande } from "@/lib/services/bl";
import { creerDemandeDevis, listerDemandesATraiter, supprimerDemandeDevis } from "@/lib/services/demandes-devis";
import { creerDevis, supprimerDevisBrouillon, validerDevis } from "@/lib/services/devis";
import { tableauObjectifs, tonObjectif } from "@/lib/services/objectifs";
import { creerFactureManuelle } from "@/lib/services/factures";
import { compteursMenu } from "@/lib/services/compteurs-menu";
import { suiviDevis } from "@/lib/services/suivi-devis";
import { factureManuelleSchema } from "@/lib/validators/facture";
import { devisSchema } from "@/lib/validators/devis";
import { creneau, ligne, resetDb, seedBase } from "./helpers";

let b: Awaited<ReturnType<typeof seedBase>>;
beforeEach(async () => {
  await resetDb();
  b = await seedBase();
});
const stockDe = async (id: string) => (await db.piece.findUniqueOrThrow({ where: { id } })).stock;

describe("devis à traiter", () => {
  it("noté en texte libre, puis « Faire le devis » : la demande quitte « À traiter »", async () => {
    const libre = await creerDemandeDevis(b.user.id, { texte: "M. Petit, 4 pneus 205/55 R16" });
    const avecClient = await creerDemandeDevis(b.user.id, { texte: "Embrayage", clientId: b.client.id, vehiculeId: b.vehicule.id });
    expect((await listerDemandesATraiter()).map((d) => d.id)).toEqual([libre.id, avecClient.id]);

    const d = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1)], demandeId: avecClient.id });
    expect((await db.demandeDevis.findUniqueOrThrow({ where: { id: avecClient.id } })).devisId).toBe(d.id);
    expect((await listerDemandesATraiter()).map((x) => x.id)).toEqual([libre.id]);

    await supprimerDemandeDevis(libre.id);
    expect(await listerDemandesATraiter()).toEqual([]);
  });

  it("un véhicule sans son client est refusé", async () => {
    await expect(creerDemandeDevis(b.user.id, { texte: "x", vehiculeId: b.vehicule.id })).rejects.toMatchObject({ code: "VEHICULE_INVALIDE" });
  });
});

describe("pièces à commander : commandée par pièce", () => {
  it("J / J+1 / date libre ; la date reste après modification et s'affiche au tableau de bord", async () => {
    const bc = await creerBonCommande({ fournisseur: "Oscaro", lignes: [{ pieceId: b.p1.id, quantite: 2 }, { pieceId: b.p2.id, quantite: 1 }] });
    const l1 = await db.ligneBonCommande.findFirstOrThrow({ where: { bonCommandeId: bc.id, pieceId: b.p1.id } });
    await commanderLigne(bc.id, l1.id, "2027-01-05");
    await modifierBonCommande(bc.id, { fournisseur: "Oscaro", lignes: [{ pieceId: b.p1.id, quantite: 3 }, { pieceId: b.p2.id, quantite: 1 }] });
    const apres = await db.ligneBonCommande.findMany({ where: { bonCommandeId: bc.id } });
    expect(apres.find((l) => l.pieceId === b.p1.id)).toMatchObject({ commandeeLe: expect.any(Date), livraisonPrevue: new Date("2027-01-05T00:00:00Z") });
    expect(apres.find((l) => l.pieceId === b.p2.id)?.commandeeLe).toBeNull();

    const autres = (await piecesACommander()).autres;
    expect(autres.find((p) => p.pieceId === b.p1.id)?.commande).toMatchObject({ commandee: true, livraison: "2027-01-05" });
    expect(autres.find((p) => p.pieceId === b.p2.id)?.commande).toMatchObject({ commandee: false, livraison: null });
  });
});

describe("facture : pièce rapportée par le client", () => {
  it("ligne en négatif déduite du total, quantité remise en stock à l'émission", async () => {
    const f = await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 2, 50), { ...ligne(b.p2.id, -1, 10), designation: "Pièce rapportée : Filtre" }] });
    const facture = await db.facture.findUniqueOrThrow({ where: { id: f.id } });
    expect(Number(facture.totalHT)).toBe(90);
    expect(await stockDe(b.p1.id)).toBe(3);
    expect(await stockDe(b.p2.id)).toBe(6);
  });

  it("jamais de total négatif ; jamais de négatif hors pièce du stock ni sur un devis", async () => {
    await expect(creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, -1)] })).rejects.toMatchObject({ code: "TOTAL_NEGATIF" });
    const libre = { type: "MAIN_OEUVRE" as const, designation: "Remise", quantite: -1, prixUnitaireHT: 10, tvaRate: 20 };
    expect(factureManuelleSchema.safeParse({ clientId: b.client.id, lignes: [libre] }).success).toBe(false);
    expect(devisSchema.safeParse({ type: "PIECE", clientId: b.client.id, lignes: [ligne(b.p1.id, -1)] }).success).toBe(false);
  });
});

describe("pièce consignée", () => {
  it("à l'émission de la facture : retour « Consigne · à récupérer » (montant HT)", async () => {
    await db.piece.update({ where: { id: b.p1.id }, data: { consignee: true, montantConsigneTTC: 24 } });
    const f = await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 2)] });
    const r = await db.retourPiece.findFirstOrThrow({ where: { pieceId: b.p1.id } });
    expect(r).toMatchObject({ type: "CONSIGNE", statut: "EN_ATTENTE", quantite: 2, clientId: b.client.id });
    expect(Number(r.montantConsigneHT)).toBe(40);
    expect(r.notes).toContain((await db.facture.findUniqueOrThrow({ where: { id: f.id } })).numero!);
    // Brouillon : rien tant qu'il n'est pas émis.
    await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 1)], brouillon: true });
    expect(await db.retourPiece.count()).toBe(1);
  });
});

describe("avoirs", () => {
  it("lignes et quantités au choix, suite AV, remise en stock, jamais plus que facturé ; utilisé au paiement", async () => {
    const f = await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 2, 50), { type: "MAIN_OEUVRE", designation: "MO", quantite: 1, prixUnitaireHT: 100, tvaRate: 20 }] });
    const lp = await db.ligneFacture.findFirstOrThrow({ where: { factureId: f.id, pieceId: b.p1.id } });
    const a = await creerAvoir(b.user.id, f.id, { remboursement: "A_DEDUIRE", lignes: [{ ligneFactureId: lp.id, quantite: 1, remiseEnStock: true }] });
    expect(a.numero).toMatch(/^AV-\d{4}-0001$/);
    expect(a.totalTTC).toBe(60);
    expect(await stockDe(b.p1.id)).toBe(4);
    expect((await lignesAvoirables(f.id)).find((l) => l.id === lp.id)?.restante).toBe(1);
    await expect(creerAvoir(b.user.id, f.id, { remboursement: "REMBOURSE", lignes: [{ ligneFactureId: lp.id, quantite: 2 }] })).rejects.toMatchObject({ code: "QUANTITE_INVALIDE" });

    // Prochaine facture du client : l'avoir est proposé, puis déduit (paiement « Avoir »).
    expect(await avoirsDisponibles(b.client.id)).toEqual([{ id: a.id, numero: a.numero, disponible: 60 }]);
    const g = await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p2.id, 1, 25)] });
    const r = await utiliserAvoir(g.id, a.id);
    expect(r).toMatchObject({ montant: 30, statut: "PAYEE", reste: 0 });
    expect(await avoirsDisponibles(b.client.id)).toEqual([{ id: a.id, numero: a.numero, disponible: 30 }]);
    expect(await db.paiement.findFirstOrThrow({ where: { factureId: g.id } })).toMatchObject({ mode: "AVOIR", avoirId: a.id });
  });

  it("un avoir remboursé n'est pas proposé ; impossible sur un brouillon", async () => {
    const f = await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 1)] });
    const lp = await db.ligneFacture.findFirstOrThrow({ where: { factureId: f.id } });
    await creerAvoir(b.user.id, f.id, { remboursement: "REMBOURSE", lignes: [{ ligneFactureId: lp.id, quantite: 1 }] });
    expect(await avoirsDisponibles(b.client.id)).toEqual([]);
    expect(await stockDe(b.p1.id)).toBe(4);
    const brouillon = await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 1)], brouillon: true });
    const lb = await db.ligneFacture.findFirstOrThrow({ where: { factureId: brouillon.id } });
    await expect(creerAvoir(b.user.id, brouillon.id, { remboursement: "REMBOURSE", lignes: [{ ligneFactureId: lb.id, quantite: 1 }] })).rejects.toMatchObject({ code: "STATUT_INVALIDE" });
  });
});

describe("pièces à préparer", () => {
  it("OR d'un devis mécanique validé et BL en attente ; imprimer et « en cours » gardent la ligne, « Préparé » la retire", async () => {
    const d = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 7)] });
    await validerDevis(d.id, creneau(b.meca.id));
    const p = await creerDevis(b.user.id, { type: "PIECE", clientId: b.client.id, lignes: [ligne(b.p2.id, 2)] });
    await validerDevis(p.id, {});
    const liste = await piecesAPreparer();
    expect(liste.mecanique).toHaveLength(1);
    expect(liste.mecanique[0]).toMatchObject({ client: "Jean Durand", pour: expect.any(Date), statut: null, pieces: [{ reference: "P1", quantite: 7, manque: 2 }] });
    expect(liste.vente).toHaveLength(1);
    expect(liste.vente[0].pieces).toMatchObject([{ reference: "P2", quantite: 2, manque: 0 }]);

    const or = liste.mecanique[0];
    await marquerPreparation("OR", or.id, "imprime");
    await marquerPreparation("OR", or.id, "en-cours");
    expect((await piecesAPreparer()).mecanique[0]).toMatchObject({ imprimeLe: expect.any(Date), statut: "EN_COURS" });
    await marquerPreparation("OR", or.id, "prepare");
    expect((await piecesAPreparer()).mecanique).toEqual([]);
    await marquerPreparation("BL", liste.vente[0].id, "prepare");
    expect((await piecesAPreparer()).vente).toEqual([]);
  });
});

describe("suivi des devis et compteurs du menu", () => {
  it("brouillon, envoyé sans réponse (rouge), validé avec RDV (vert) et pièces à commander ; compteurs", async () => {
    const brouillon = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p2.id, 1)] });
    const envoye = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p2.id, 1)] });
    await db.devis.update({ where: { id: envoye.id }, data: { statut: "ENVOYE" } });
    const valide = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 7)] });
    await validerDevis(valide.id, { mecanicienId: b.meca.id, rdv: { debut: "2027-06-11T10:00", fin: "2027-06-11T11:00" } });

    const plusTard = new Date(Date.now() + 5 * 24 * 3600 * 1000);
    const s = await suiviDevis([brouillon.id, envoye.id, valide.id], plusTard);
    expect(s.get(brouillon.id)).toEqual([{ texte: "Pas envoyé depuis 5 j", ton: "warn" }]);
    expect(s.get(envoye.id)).toEqual([{ texte: "Sans réponse depuis 5 j", ton: "danger" }]);
    expect(s.get(valide.id)).toEqual([expect.objectContaining({ texte: expect.stringMatching(/^RDV .*10:00$/), ton: "ok" }), { texte: "1 pièce à commander", ton: "warn" }]);
    expect((await suiviDevis([envoye.id]))?.get(envoye.id)?.[0]).toMatchObject({ texte: expect.stringMatching(/^Envoyé aujourd'hui/), ton: "neutral" });

    await creerDemandeDevis(b.user.id, { texte: "Pneus" });
    const c = await compteursMenu({ id: b.user.id, role: "SECRETARIAT" });
    expect(c["/devis"]).toEqual({ n: 1, ton: "warn", libelle: "1 devis à traiter" });
    expect(c["/pieces-a-preparer"].n).toBe(1);
    expect(c["/bons-livraison"].n).toBeGreaterThan(0);
    expect(await compteursMenu({ id: b.meca.id, role: "MECANICIEN" })).toEqual({});
  });
});

describe("lot 7 : pièces à commander, brouillons, objectifs", () => {
  it("une ligne par pièce ; « Pièce reçue » : stock +, la pièce quitte la liste (historique) ; retirer une pièce non commandée", async () => {
    const bc = await creerBonCommande({ fournisseur: "Oscaro", lignes: [{ pieceId: b.p1.id, quantite: 3 }, { pieceId: b.p2.id, quantite: 1 }] });
    const lignes = await listerPiecesACommander();
    expect(lignes.map((l) => l.piece.reference).sort()).toEqual(["P1", "P2"]);
    const l1 = lignes.find((l) => l.piece.id === b.p1.id)!;
    await recevoirLigne(bc.id, l1.id);
    expect(await stockDe(b.p1.id)).toBe(8);
    expect((await listerPiecesACommander()).map((l) => l.piece.reference)).toEqual(["P2"]);
    expect((await listerPiecesACommander({ recues: true }))[0]).toMatchObject({ id: l1.id, recueLe: expect.any(Date) });
    await expect(recevoirLigne(bc.id, l1.id)).rejects.toMatchObject({ code: "STATUT_INVALIDE" });

    const l2 = (await listerPiecesACommander())[0];
    await commanderLigne(bc.id, l2.id, "2027-01-05");
    await expect(supprimerLigneCommande(bc.id, l2.id)).rejects.toMatchObject({ code: "STATUT_INVALIDE" });
    const bc2 = await creerBonCommande({ fournisseur: "X", lignes: [{ pieceId: b.p2.id, quantite: 2 }] });
    const l3 = await db.ligneBonCommande.findFirstOrThrow({ where: { bonCommandeId: bc2.id } });
    await supprimerLigneCommande(bc2.id, l3.id);
    expect(await db.bonCommande.count({ where: { id: bc2.id } })).toBe(0);
  });

  it("supprimer un brouillon (pas un devis envoyé) ; la demande d'origine revient dans « À traiter »", async () => {
    const dem = await creerDemandeDevis(b.user.id, { texte: "Freins" });
    const d = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1)], demandeId: dem.id });
    expect(await listerDemandesATraiter()).toEqual([]);
    await supprimerDevisBrouillon(d.id);
    expect(await db.devis.count({ where: { id: d.id } })).toBe(0);
    expect((await listerDemandesATraiter()).map((x) => x.id)).toEqual([dem.id]);
    const envoye = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1)] });
    await db.devis.update({ where: { id: envoye.id }, data: { statut: "ENVOYE" } });
    await expect(supprimerDevisBrouillon(envoye.id)).rejects.toMatchObject({ code: "STATUT_INVALIDE" });
  });

  it("objectifs : semaine et mois (HT, TTC, %), répartition par type, semaines du mois ; couleurs 40 / 70 %", async () => {
    expect([tonObjectif(39), tonObjectif(40), tonObjectif(69), tonObjectif(70), tonObjectif(130)]).toEqual(["danger", "warn", "warn", "ok", "ok"]);
    await db.parametreGarage.updateMany({ data: { objectifSemaineHT: 1000, objectifMoisHT: 4000 } });
    await creerFactureManuelle(b.user.id, { clientId: b.client.id, lignes: [ligne(b.p1.id, 2, 50), { type: "MAIN_OEUVRE", designation: "MO", quantite: 1, prixUnitaireHT: 100, tvaRate: 20 }] });
    const t = await tableauObjectifs();
    expect(t.semaine).toMatchObject({ realiseHT: 200, realiseTTC: 240, objectifHT: 1000, pct: 20 });
    expect(t.mois).toMatchObject({ realiseHT: 200, objectifHT: 4000, pct: 5 });
    expect(t.repartition).toEqual([
      { type: "PIECE", ht: 100 },
      { type: "MAIN_OEUVRE", ht: 100 },
      { type: "FORFAIT", ht: 0 },
      { type: "FRAIS_DIVERS", ht: 0 },
    ]);
    expect(t.semaines.reduce((s, x) => s + x.ht, 0)).toBe(200);
    expect(t.semaines.filter((x) => x.enCours)).toHaveLength(1);
  });
});
