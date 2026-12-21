import { inflateSync } from "node:zlib";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/session";

let courant: CurrentUser | null = null;
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => courant }));

import { db } from "@/lib/db";
import { PATCH as statutRetour } from "@/app/api/retours/[id]/statut/route";
import { GET as adressePublique } from "@/app/api/public/adresse/route";
import { GET as vehiculesGet } from "@/app/api/vehicules/route";
import { rechercherAdresses } from "@/lib/integrations/adresse";
import { pdfFacture } from "@/lib/pdf/facture";
import { piecesACommander } from "@/lib/services/a-commander";
import { creerDevis, modifierDevis, validerDevis } from "@/lib/services/devis";
import { creerFactureDepuisDevis, emettreBrouillon } from "@/lib/services/factures";
import { creerRetour } from "@/lib/services/retours";
import { sortirPiece } from "@/lib/services/sorties";
import { ajouterProprietaire, changerProprietaire, estProprietaire, listerProprietaires } from "@/lib/services/proprietaires";
import { terminerOrdre } from "@/lib/services/ordres";
import { creneau, ligne, resetDb, seedBase, GARAGE_TEST } from "./helpers";

let b: Awaited<ReturnType<typeof seedBase>>;
const req = (url: string, method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost${url}`, { method, headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });
function textePdf(pdf: Uint8Array): string {
  let out = "";
  for (const m of Buffer.from(pdf).toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\nendstream/g)) {
    try {
      const flux = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
      for (const h of flux.matchAll(/<([0-9A-Fa-f]+)>/g)) out += `${Buffer.from(h[1], "hex").toString("latin1")}\n`;
    } catch {
      /* flux binaire */
    }
  }
  return out;
}

beforeEach(async () => {
  await resetDb();
  b = await seedBase();
  courant = { id: b.user.id, tenantId: GARAGE_TEST, role: "SECRETARIAT", email: "s@t.fr", firstName: "S", lastName: "T" };
});
afterEach(() => vi.unstubAllGlobals());

const mecanique = (lignes: Parameters<typeof creerDevis>[1]["lignes"]) => creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes });

describe("retours : statut depuis la liste", () => {
  it("enregistré immédiatement, avec la date de traitement", async () => {
    const r = await creerRetour(b.user.id, { type: "CONSIGNE", designation: "Batterie", quantite: 1 });
    expect((await statutRetour(req(`/api/retours/${r.id}/statut`, "PATCH", { statut: "CLOTUREE" }), ctx({ id: r.id }))).status).toBe(200);
    expect(await db.retourPiece.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ statut: "CLOTUREE", dateTraitement: expect.any(Date) });
    expect((await statutRetour(req(`/api/retours/${r.id}/statut`, "PATCH", { statut: "INCONNU" }), ctx({ id: r.id }))).status).toBe(400);
  });
});

describe("adresses", () => {
  it("suggestions de la Base Adresse Nationale ; la route publique exige un lien d'inscription valide", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { label: "12 Rue des Lilas 69003 Lyon" } }, { properties: { label: "12 Rue des Lilas 69003 Lyon" } }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await rechercherAdresses("12 rue des lilas")).toEqual([{ label: "12 Rue des Lilas 69003 Lyon" }]);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/^https:\/\/data\.geopf\.fr\/geocodage\/search\?q=12%20rue%20des%20lilas&autocomplete=1&limit=6$/);
    expect(await rechercherAdresses("12")).toEqual([]);
    expect((await adressePublique(req("/api/public/adresse?q=12+rue&jeton=faux-jeton-inexistant"))).status).toBe(403);
  });
});

describe("factures : coordonnées du client figées à l'émission", () => {
  it("la facture émise garde le nom et l'adresse du jour de l'émission", async () => {
    await db.client.update({ where: { id: b.client.id }, data: { address: "1 rue Avant, 75001 Paris" } });
    const { id } = await mecanique([ligne(b.p1.id, 1)]);
    await validerDevis(id, creneau(b.meca.id));
    const f = await creerFactureDepuisDevis(id, b.user.id);
    await db.client.update({ where: { id: b.client.id }, data: { lastName: "Nouveau", address: "9 avenue Après, 13000 Marseille" } });
    const texte = textePdf((await pdfFacture(f.id))!.pdf);
    expect(texte).toContain("1 rue Avant, 75001 Paris");
    expect(texte).not.toContain("Après");
    expect((await db.facture.findUniqueOrThrow({ where: { id: f.id } })).clientFige).toMatchObject({ adresse: "1 rue Avant, 75001 Paris" });
  });
});

describe("devis validé modifiable jusqu'à l'émission de la facture", () => {
  it("stock réajusté, OR mis à jour (tâches cochées conservées, atelier prévenu), facture brouillon synchronisée, puis refus une fois émise", async () => {
    const mo = { type: "MAIN_OEUVRE" as const, designation: "Remplacement plaquettes", quantite: 1, prixUnitaireHT: 60, tvaRate: 20 };
    const { id } = await mecanique([ligne(b.p1.id, 2), mo]);
    const { ordre } = await validerDevis(id, creneau(b.meca.id));
    expect((await db.piece.findUniqueOrThrow({ where: { id: b.p1.id } })).stock).toBe(3);
    await db.tacheOR.updateMany({ where: { ordreId: ordre!.id }, data: { terminee: true } });

    const r = await modifierDevis(id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1), mo, ligne(b.p2.id, 1), { ...mo, designation: "Purge" }] });
    expect(r).toMatchObject({ statut: "VALIDE" });
    expect((await db.piece.findUniqueOrThrow({ where: { id: b.p1.id } })).stock).toBe(4); // une plaquette rendue
    expect((await db.piece.findUniqueOrThrow({ where: { id: b.p2.id } })).stock).toBe(4); // un filtre sorti
    const taches = await db.tacheOR.findMany({ where: { ordreId: ordre!.id }, orderBy: { position: "asc" } });
    expect(taches.map((t) => [t.designation, t.terminee])).toEqual([["Remplacement plaquettes", true], ["Purge", false]]);
    expect((await db.ordreReparation.findUniqueOrThrow({ where: { id: ordre!.id } })).devisModifieLe).toBeInstanceOf(Date);

    // Changement de client ou de type refusé.
    await expect(modifierDevis(id, { type: "PIECE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [mo] })).rejects.toMatchObject({ code: "TYPE_FIGE" });

    // Fin de l'OR : facture brouillon ; une nouvelle modification la met à jour.
    await db.ordreReparation.update({ where: { id: ordre!.id }, data: { statut: "EN_COURS" } });
    await db.ficheControle.upsert({ where: { ordreId: ordre!.id }, create: { ordreId: ordre!.id, statut: "TRANSMISE" }, update: { statut: "TRANSMISE" } });
    const { factureId } = await terminerOrdre(ordre!.id, 90000);
    await modifierDevis(id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [mo] });
    const brouillon = await db.facture.findUniqueOrThrow({ where: { id: factureId }, include: { lignes: true } });
    expect(brouillon.lignes.map((l) => l.designation)).toEqual(["Remplacement plaquettes"]);
    expect(Number(brouillon.totalHT)).toBe(60);

    await emettreBrouillon(factureId, b.user.id);
    await expect(modifierDevis(id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [mo] })).rejects.toMatchObject({ code: "DEJA_FACTURE" });
  });

  it("une pièce qui n'est plus nécessaire est retirée des Pièces à commander automatiques non réceptionnées", async () => {
    // p2 : stock 5, seuil 2 → 4 filtres font passer sous le seuil (commande automatique).
    const { id } = await mecanique([ligne(b.p2.id, 4)]);
    await validerDevis(id, creneau(b.meca.id));
    expect(await db.ligneBonCommande.count({ where: { pieceId: b.p2.id } })).toBe(1);
    await modifierDevis(id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p2.id, 1)] });
    expect((await db.piece.findUniqueOrThrow({ where: { id: b.p2.id } })).stock).toBe(4);
    expect(await db.ligneBonCommande.count({ where: { pieceId: b.p2.id } })).toBe(0);
  });
});

describe("tableau de bord : pièces à commander", () => {
  it("d'abord les pièces manquantes pour un devis validé, avec son numéro, son client et son prochain rendez-vous", async () => {
    const d = await mecanique([ligne(b.p1.id, 7)]); // stock 5 → -2
    await validerDevis(d.id, creneau(b.meca.id));
    const r = await piecesACommander(8, new Date("2000-01-01T00:00:00Z"));
    expect(r.devis).toHaveLength(1);
    expect(r.devis[0]).toMatchObject({ pieceId: b.p1.id, quantite: 2, devis: { id: d.id }, autresDevis: 0, client: "Jean Durand", rdv: { debut: expect.any(Date) } });
    expect(r.devis[0].commande).not.toBeNull();
    expect(r.autres.find((p) => p.pieceId === b.p1.id)).toBeUndefined();
  });

  it("une pièce d'un devis non validé n'apparaît jamais (ni manquante, ni à commander)", async () => {
    await mecanique([ligne(b.p1.id, 7)]);
    await creerDevis(b.user.id, { type: "PIECE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p2.id, 9)] });
    const r = await piecesACommander(8, new Date("2000-01-01T00:00:00Z"));
    expect(r.devis).toEqual([]);
    expect(r.autres).toEqual([]);
    expect((await db.piece.findUniqueOrThrow({ where: { id: b.p1.id } })).stock).toBe(5);
  });

  it("le rendez-vous le plus proche passe en premier ; les autres pièces indiquent leur origine", async () => {
    const loin = await mecanique([ligne(b.p1.id, 6)]);
    const proche = await mecanique([ligne(b.p2.id, 6)]);
    await validerDevis(loin.id, { mecanicienId: b.meca.id, rdv: { debut: "2027-06-20T09:00", fin: "2027-06-20T10:00" } });
    await validerDevis(proche.id, { mecanicienId: b.meca.id, rdv: { debut: "2027-06-10T09:00", fin: "2027-06-10T10:00" } });
    const r = await piecesACommander(8, new Date("2000-01-01T00:00:00Z"));
    expect(r.devis.map((p) => p.devis.id)).toEqual([proche.id, loin.id]);

    // Sortie pour le garage sous le seuil d'alerte, et commande faite à la main.
    const nettoyant = await db.piece.create({ data: { reference: "NET", nom: "Nettoyant freins", prixVenteHT: 5, stock: 3, seuilAlerte: 2 } });
    const ampoule = await db.piece.create({ data: { reference: "H7", nom: "Ampoule H7", prixVenteHT: 5, stock: 10 } });
    await sortirPiece({ id: b.user.id, role: "SECRETARIAT" }, { pieceId: nettoyant.id, quantite: 2 });
    await db.bonCommande.create({ data: { numero: "BC-MAIN", fournisseur: "Oscaro", lignes: { create: [{ pieceId: ampoule.id, quantite: 4 }] } } });
    const autres = (await piecesACommander(8, new Date("2000-01-01T00:00:00Z"))).autres;
    expect(autres.find((p) => p.pieceId === nettoyant.id)).toMatchObject({ origine: "SORTIE_GARAGE" });
    expect(autres.find((p) => p.pieceId === ampoule.id)).toMatchObject({ origine: "MANUELLE", quantite: 4 });
  });
});

describe("véhicule : plusieurs propriétaires et historique", () => {
  it("co-propriétaire accepté sur un devis, une ligne par propriétaire à la recherche ; changement de propriétaire → historique", async () => {
    const conjoint = await db.client.create({ data: { type: "PARTICULIER", firstName: "Marie", lastName: "Durand" } });
    const acheteur = await db.client.create({ data: { type: "PARTICULIER", firstName: "Paul", lastName: "Martin" } });
    await ajouterProprietaire(b.vehicule.id, conjoint.id);
    expect(await estProprietaire(db, b.vehicule.id, conjoint.id)).toBe(true);
    await creerDevis(b.user.id, { type: "MECANIQUE", clientId: conjoint.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1)] });

    const hits = (await (await vehiculesGet(req("/api/vehicules?q=AB-123"), ctx())).json()).data as { id: string; client: { id: string } | null }[];
    expect(hits.map((h) => h.client?.id).sort()).toEqual([b.client.id, conjoint.id].sort());
    const duConjoint = (await (await vehiculesGet(req(`/api/vehicules?clientId=${conjoint.id}`), ctx())).json()).data as { id: string }[];
    expect(duConjoint.map((v) => v.id)).toEqual([b.vehicule.id]);

    await changerProprietaire(b.vehicule.id, [acheteur.id]);
    const l = await listerProprietaires(b.vehicule.id);
    expect(l.filter((p) => !p.jusquAu).map((p) => p.clientId)).toEqual([acheteur.id]);
    expect(l.filter((p) => p.jusquAu).map((p) => p.clientId).sort()).toEqual([b.client.id, conjoint.id].sort());
    expect((await db.vehicule.findUniqueOrThrow({ where: { id: b.vehicule.id } })).clientId).toBe(acheteur.id);
    // L'ancien propriétaire ne peut plus faire de nouveau devis pour ce véhicule ; il garde ses devis passés.
    await expect(creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1)] })).rejects.toMatchObject({ code: "VEHICULE_INVALIDE" });
    expect(await db.devis.count({ where: { clientId: conjoint.id } })).toBe(1);
  });
});
