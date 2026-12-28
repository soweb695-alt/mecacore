import "server-only";
import { db, type Tx } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import type { Prisma, TypeLigne } from "@/generated/prisma/client";
import { lireComposition, type PieceComprise } from "@/lib/composition";
import { titreSection } from "@/lib/sections";
import { calculerTotaux, colonnesRemiseGlobale, lireRemiseGlobale, prixLigne, prixUnitaireTTC } from "@/lib/money";
import { prochainNumero } from "@/lib/numbering";
import { rattacherDevis } from "@/lib/services/demandes-devis";
import { verifierReapprovisionnement } from "@/lib/services/reappro";
import { synchroniserBrouillonDevisTx } from "@/lib/services/factures";
import { ajouterProprietaireTx, estProprietaire, nbProprietaires } from "@/lib/services/proprietaires";
import { enregistrerRdvTx } from "@/lib/services/rdv";
import { canSeeMargins, type PermissionUser } from "@/lib/permissions";
import type { DevisInput } from "@/lib/validators/devis";

export interface PenurieStock {
  pieceId: string;
  reference: string;
  nom: string;
  demande: number;
  disponible: number;
}

/**
 * Quantités demandées par pièce : lignes PIECE liées au stock + pièces comprises dans la ligne (forfait du tarif ou
 * rattachées depuis le descriptif), multipliées par la quantité de la ligne.
 */
export function quantitesParPiece(lignes: { type: TypeLigne | string; pieceId?: string | null; quantite: number; composition?: unknown }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lignes) {
    if (l.type === "PIECE" && l.pieceId) m.set(l.pieceId, (m.get(l.pieceId) ?? 0) + l.quantite);
    for (const p of lireComposition(l.composition)) m.set(p.pieceId, (m.get(p.pieceId) ?? 0) + p.quantite * l.quantite);
  }
  return m;
}

/**
 * Pièces comprises dans les forfaits du devis, lues dans les tarifs (jamais fournies par le client) et figées sur la ligne.
 * Clé : index de la ligne. Un forfait qui contient des pièces doit avoir une quantité entière.
 */
async function compositions(tx: Tx, input: DevisInput): Promise<Map<number, PieceComprise[]>> {
  const ids = [...new Set(input.lignes.flatMap((l) => (l.type === "FORFAIT" && l.tarifId ? [l.tarifId] : [])))];
  const out = new Map<number, PieceComprise[]>();
  if (ids.length === 0) return out;
  const tarifs = await tx.tarif.findMany({ where: { id: { in: ids } }, include: { pieces: { include: { piece: { select: { reference: true, nom: true } } }, orderBy: { id: "asc" } } } });
  const parId = new Map(tarifs.map((t) => [t.id, t.pieces.map((p) => ({ pieceId: p.pieceId, reference: p.piece.reference, nom: p.piece.nom, quantite: p.quantite }))]));
  input.lignes.forEach((l, i) => {
    const pieces = l.type === "FORFAIT" && l.tarifId ? (parId.get(l.tarifId) ?? []) : [];
    if (pieces.length === 0) return;
    if (!Number.isInteger(l.quantite)) throw new ApiError(400, `Le forfait « ${l.designation} » comprend des pièces : sa quantité doit être un nombre entier`, "QUANTITE_INVALIDE");
    out.set(i, pieces);
  });
  return out;
}

/**
 * Pièces rattachées depuis le descriptif des lignes, lues dans le stock (référence et nom figés sur la ligne).
 * Clé : index de la ligne. Une pièce inexistante ou désactivée est refusée.
 */
export async function piecesDuDescriptif(tx: Tx, lignes: { piecesDescriptif?: { pieceId: string; quantite: number }[] }[]): Promise<Map<number, PieceComprise[]>> {
  const ids = [...new Set(lignes.flatMap((l) => (l.piecesDescriptif ?? []).map((p) => p.pieceId)))];
  const out = new Map<number, PieceComprise[]>();
  if (ids.length === 0) return out;
  const pieces = await tx.piece.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, reference: true, nom: true } });
  if (pieces.length !== ids.length) throw new ApiError(400, "Une pièce rattachée au descriptif n'existe plus ou est désactivée", "PIECE_INTROUVABLE");
  const parId = new Map(pieces.map((p) => [p.id, p]));
  lignes.forEach((l, i) => {
    if (!l.piecesDescriptif?.length) return;
    out.set(
      i,
      l.piecesDescriptif.map((p) => ({ pieceId: p.pieceId, reference: parId.get(p.pieceId)!.reference, nom: parId.get(p.pieceId)!.nom, quantite: p.quantite, descriptif: true })),
    );
  });
  return out;
}

/** Pièces du tarif (forfait) puis pièces du descriptif d'une même ligne. */
export function fusionnerCompositions(...cartes: Map<number, PieceComprise[]>[]): Map<number, PieceComprise[]> {
  const out = new Map<number, PieceComprise[]>();
  for (const c of cartes) for (const [i, ps] of c) out.set(i, [...(out.get(i) ?? []), ...ps]);
  return out;
}

/** Détecte les pièces dont la quantité demandée dépasse le stock disponible. */
export function calculerPenuries(
  demandes: Map<string, number>,
  pieces: { id: string; reference: string; nom: string; stock: number }[],
): PenurieStock[] {
  const out: PenurieStock[] = [];
  for (const p of pieces) {
    const demande = demandes.get(p.id) ?? 0;
    if (demande > p.stock) out.push({ pieceId: p.id, reference: p.reference, nom: p.nom, demande, disponible: p.stock });
  }
  return out;
}

/**
 * Vérifie que les pièces du devis existent et sont actives, et renvoie les pénuries éventuelles.
 * Un stock insuffisant n'est PAS bloquant : le devis peut être enregistré et validé (le stock devient alors négatif,
 * ce qui matérialise les pièces dues) ; l'interface affiche une alerte.
 */
async function verifierStock(tx: Tx, demandes: Map<string, number>): Promise<PenurieStock[]> {
  if (demandes.size === 0) return [];
  const pieces = await tx.piece.findMany({
    where: { id: { in: [...demandes.keys()] } },
    select: { id: true, reference: true, nom: true, stock: true, isActive: true },
  });
  if (pieces.length !== demandes.size || pieces.some((p) => !p.isActive)) {
    throw new ApiError(400, "Une pièce du devis n'existe plus ou est désactivée", "PIECE_INTROUVABLE");
  }
  return calculerPenuries(demandes, pieces);
}

/** Pénuries d'un devis enregistré (alerte avant validation). */
export async function penuriesDevis(id: string): Promise<PenurieStock[]> {
  const lignes = await db.ligneDevis.findMany({ where: { devisId: id }, select: { type: true, pieceId: true, quantite: true, composition: true } });
  const demandes = quantitesParPiece(lignes.map((l) => ({ ...l, quantite: Number(l.quantite) })));
  if (demandes.size === 0) return [];
  const pieces = await db.piece.findMany({ where: { id: { in: [...demandes.keys()] } }, select: { id: true, reference: true, nom: true, stock: true } });
  return calculerPenuries(demandes, pieces);
}

async function preparer(tx: Tx, input: DevisInput) {
  const client = await tx.client.findUnique({ where: { id: input.clientId } });
  if (!client || client.anonymiseLe || !client.isActive) throw new ApiError(400, "Client introuvable", "CLIENT_INTROUVABLE");
  if (input.vehiculeId) {
    const v = await tx.vehicule.findUnique({ where: { id: input.vehiculeId }, select: { id: true } });
    if (!v) throw new ApiError(400, "Véhicule introuvable", "VEHICULE_INVALIDE");
    const sansProprietaire = (await nbProprietaires(tx, v.id)) === 0;
    if (!sansProprietaire && !(await estProprietaire(tx, v.id, client.id))) {
      throw new ApiError(400, "Ce client n'est pas propriétaire de ce véhicule. Ajoutez-le comme propriétaire depuis la fiche du véhicule.", "VEHICULE_INVALIDE");
    }
    // Véhicule sans propriétaire : le client du devis en devient propriétaire. Kilométrage et date de CT sont mis à jour si saisis.
    if (sansProprietaire) await ajouterProprietaireTx(tx, v.id, client.id);
    await tx.vehicule.update({
      where: { id: input.vehiculeId },
      data: {
        ...(input.kilometrage != null ? { kilometrage: input.kilometrage } : {}),
        ...(input.prochainCT ? { prochainCT: new Date(`${input.prochainCT}T12:00:00Z`) } : {}),
      },
    });
  }
  // Pièces (et pièces des forfaits) : doivent exister ; un stock insuffisant est signalé mais ne bloque pas.
  const compos = fusionnerCompositions(await compositions(tx, input), await piecesDuDescriptif(tx, input.lignes));
  const penuries = await verifierStock(tx, quantitesParPiece(input.lignes.map((l, i) => ({ ...l, composition: compos.get(i) }))));

  let totaux;
  try {
    totaux = colonnesRemiseGlobale(calculerTotaux(input.lignes), input.remise);
  } catch {
    throw new ApiError(400, "La remise doit être inférieure au total du devis", "REMISE_INVALIDE");
  }
  const remisePro = client.type === "PRO" ? Number(client.discountRate) : 0;
  return { client, totaux, remisePro, compos, penuries };
}

function lignesData(input: DevisInput, compos: Map<number, PieceComprise[]>) {
  return input.lignes.map((l, i) => {
    // Le PU TTC fait foi : PU HT et total HT en sont déduits ici, quel que soit le HT envoyé par le client.
    const prix = prixLigne(l);
    return {
    type: l.type,
    designation: l.designation,
    description: l.description?.trim() || null,
    section: titreSection(l.section),
    quantite: l.quantite,
    ...prix,
    // La réduction ne concerne que les pièces : on ne garde un prix catalogue que sur ces lignes.
    prixCatalogueHT: l.type === "PIECE" && l.prixCatalogueHT != null && l.prixCatalogueHT > prix.prixUnitaireHT ? l.prixCatalogueHT : null,
    tvaRate: l.tvaRate,
    pieceId: l.type === "PIECE" ? (l.pieceId ?? null) : null,
    tarifId: l.type === "FORFAIT" ? (l.tarifId ?? null) : null,
    composition: (compos.get(i) as unknown as Prisma.InputJsonValue) ?? undefined,
    position: i,
    };
  });
}

function dateValidite(input: DevisInput): Date {
  if (input.dateValidite) return new Date(`${input.dateValidite}T12:00:00Z`);
  return new Date(Date.now() + 30 * 24 * 3600 * 1000);
}

export async function creerDevis(userId: string, input: DevisInput) {
  return db.$transaction(async (tx) => {
    const { totaux, remisePro, compos, penuries } = await preparer(tx, input);
    const numero = await prochainNumero(tx, "DEVIS");
    const devis = await tx.devis.create({
      data: {
        numero,
        type: input.type,
        clientId: input.clientId,
        vehiculeId: input.vehiculeId ?? null,
        userId,
        statut: "BROUILLON", // « Envoyé » seulement après un envoi par e-mail réussi
        kilometrage: input.kilometrage ?? null,
        dateValidite: dateValidite(input),
        priseEnCompteSeuil: input.priseEnCompteSeuil ?? true,
        remisePro,
        ...totaux,
        lignes: { create: lignesData(input, compos) },
      },
    });
    if (input.demandeId) await rattacherDevis(tx, input.demandeId, devis.id);
    return { id: devis.id, numero, statut: devis.statut, penuries };
  });
}

export async function modifierDevis(id: string, input: DevisInput) {
  return db.$transaction(async (tx) => {
    const existant = await tx.devis.findUnique({ where: { id }, select: { statut: true } });
    if (!existant) throw new ApiError(404, "Devis introuvable", "INTROUVABLE");
    if (existant.statut === "VALIDE") return modifierDevisValideTx(tx, id, input);
    if (existant.statut !== "ENVOYE" && existant.statut !== "BROUILLON") throw new ApiError(409, "Un devis rejeté ne peut plus être modifié", "STATUT_INVALIDE");
    const { totaux, remisePro, compos, penuries } = await preparer(tx, input);
    await tx.ligneDevis.deleteMany({ where: { devisId: id } });
    await tx.devis.update({
      where: { id },
      data: {
        type: input.type,
        clientId: input.clientId,
        vehiculeId: input.vehiculeId ?? null,
        kilometrage: input.kilometrage ?? null,
        dateValidite: dateValidite(input),
        ...(input.priseEnCompteSeuil !== undefined ? { priseEnCompteSeuil: input.priseEnCompteSeuil } : {}),
        // « Enregistrer en brouillon » : un devis déjà envoyé puis modifié repasse en brouillon (à renvoyer au client).
        ...(input.brouillon ? { statut: "BROUILLON" as const } : {}),
        remisePro,
        ...totaux,
        lignes: { create: lignesData(input, compos) },
      },
    });
    const { statut } = await tx.devis.findUniqueOrThrow({ where: { id }, select: { statut: true } });
    return { id, statut, penuries };
  });
}

/**
 * Modification d'un devis DÉJÀ VALIDÉ, possible tant que sa facture n'est pas émise :
 *  - le stock est réajusté de l'écart (pièce retirée : remise en stock ; pièce ajoutée : sortie, même en négatif) ;
 *  - Pièces à commander : ajout des pièces passées au seuil ; une pièce dont le besoin baisse et qui n'est plus au
 *    seuil est retirée des commandes automatiques encore « en attente » (rien de réceptionné) ;
 *  - OR : tâches reconstruites (celles déjà cochées gardent leur état) et badge « Devis modifié » pour l'atelier ;
 *    bon de livraison (devis de pièces) mis à jour tant qu'il n'est pas livré ; facture brouillon mise à jour.
 * Le type de devis, le client et le véhicule ne changent pas (rendez-vous, OR et bon de livraison y sont liés).
 */
async function modifierDevisValideTx(tx: Tx, id: string, input: DevisInput) {
  const avant = await tx.devis.findUniqueOrThrow({
    where: { id },
    include: { lignes: true, facture: { select: { id: true, statut: true, numero: true } }, ordre: { include: { taches: true } }, bonLivraison: true },
  });
  if (avant.facture && avant.facture.statut !== "BROUILLON") throw new ApiError(409, "La facture de ce devis est émise : il ne peut plus être modifié", "DEJA_FACTURE");
  if (input.type !== avant.type) throw new ApiError(400, "Le type d'un devis validé ne peut pas changer", "TYPE_FIGE");
  if (input.clientId !== avant.clientId || (input.vehiculeId ?? null) !== avant.vehiculeId) throw new ApiError(400, "Le client et le véhicule d'un devis validé ne peuvent pas changer", "CLIENT_FIGE");
  if (avant.bonLivraison && (avant.bonLivraison.statut === "LIVREE" || avant.bonLivraison.factureId)) throw new ApiError(409, "Le bon de livraison de ce devis est déjà livré ou facturé", "BL_LIVRE");
  if (avant.ordre?.statut === "FACTURE") throw new ApiError(409, "L'ordre de réparation est déjà facturé", "DEJA_FACTURE");

  const { totaux, remisePro, compos } = await preparer(tx, input);
  const anciennes = quantitesParPiece(avant.lignes.map((l) => ({ type: l.type, pieceId: l.pieceId, quantite: Number(l.quantite), composition: l.composition })));
  await tx.ligneDevis.deleteMany({ where: { devisId: id } });
  await tx.devis.update({
    where: { id },
    data: { kilometrage: input.kilometrage ?? null, ...(input.priseEnCompteSeuil !== undefined ? { priseEnCompteSeuil: input.priseEnCompteSeuil } : {}), remisePro, ...totaux, lignes: { create: lignesData(input, compos) } },
  });
  const nouvelles = await tx.ligneDevis.findMany({ where: { devisId: id }, orderBy: { position: "asc" } });
  const besoins = quantitesParPiece(nouvelles.map((l) => ({ type: l.type, pieceId: l.pieceId, quantite: Number(l.quantite), composition: l.composition })));

  // Stock : écart entre l'ancien et le nouveau besoin (ordre déterministe : pas d'interblocage).
  const ecarts = [...new Set([...anciennes.keys(), ...besoins.keys()])]
    .sort()
    .map((pieceId) => ({ pieceId, delta: (besoins.get(pieceId) ?? 0) - (anciennes.get(pieceId) ?? 0) }))
    .filter((e) => e.delta !== 0);
  for (const e of ecarts) await tx.$executeRaw`UPDATE "Piece" SET stock = stock - ${e.delta}, "updatedAt" = NOW() WHERE id = ${e.pieceId}`;
  const penuries = (await tx.piece.findMany({ where: { id: { in: ecarts.filter((e) => e.delta > 0).map((e) => e.pieceId) }, stock: { lt: 0 } }, select: { reference: true, nom: true, stock: true } })).map((p) => ({ reference: p.reference, nom: p.nom, demande: 0, disponible: p.stock }));

  // Pièces à commander : ajout des pièces au seuil ; retrait des besoins disparus encore non réceptionnés.
  const reappro = avant.priseEnCompteSeuil || input.priseEnCompteSeuil ? await verifierReapprovisionnement(tx, ecarts.filter((e) => e.delta > 0).map((e) => e.pieceId)) : [];
  for (const e of ecarts.filter((x) => x.delta < 0)) {
    const p = await tx.piece.findUniqueOrThrow({ where: { id: e.pieceId }, select: { stock: true, seuilAlerte: true, alerteActive: true } });
    if (p.alerteActive && p.seuilAlerte > 0 && p.stock <= p.seuilAlerte) continue; // toujours à commander
    const lignes = await tx.ligneBonCommande.findMany({ where: { pieceId: e.pieceId, quantiteRecue: 0, commandeeLe: null, bonCommande: { statut: "EN_ATTENTE", automatique: true } }, select: { id: true, bonCommandeId: true } });
    for (const l of lignes) {
      await tx.ligneBonCommande.delete({ where: { id: l.id } });
      if ((await tx.ligneBonCommande.count({ where: { bonCommandeId: l.bonCommandeId } })) === 0) await tx.bonCommande.delete({ where: { id: l.bonCommandeId } });
    }
  }

  // OR : tâches reconstruites, l'état « terminée » suit la désignation ; l'atelier est prévenu.
  if (avant.ordre) {
    const faites = new Set(avant.ordre.taches.filter((t) => t.terminee).map((t) => t.designation.trim().toLowerCase()));
    const taches = nouvelles
      .filter((l) => l.type === "MAIN_OEUVRE" || l.type === "FORFAIT")
      .map((l, i) => ({ ordreId: avant.ordre!.id, designation: l.designation, dureeHeures: l.type === "MAIN_OEUVRE" ? Number(l.quantite) : 0, position: i, terminee: faites.has(l.designation.trim().toLowerCase()) }));
    await tx.tacheOR.deleteMany({ where: { ordreId: avant.ordre.id } });
    if (taches.length) await tx.tacheOR.createMany({ data: taches });
    await tx.ordreReparation.update({ where: { id: avant.ordre.id }, data: { devisModifieLe: new Date() } });
  }
  // Bon de livraison (devis de pièces) non livré : lignes reprises.
  if (avant.bonLivraison) {
    await tx.ligneBonLivraison.deleteMany({ where: { bonLivraisonId: avant.bonLivraison.id } });
    const pieces = nouvelles.filter((l) => l.type === "PIECE");
    if (pieces.length) {
      await tx.ligneBonLivraison.createMany({ data: pieces.map((l) => ({ bonLivraisonId: avant.bonLivraison!.id, pieceId: l.pieceId, designation: l.designation, quantite: Math.max(1, Math.round(Number(l.quantite))) })) });
    }
  }
  await synchroniserBrouillonDevisTx(tx, id);
  return { id, statut: "VALIDE" as const, penuries, reappro, modifieApresValidation: true };
}

export async function rejeterDevis(id: string, motif: string) {
  const r = await db.devis.updateMany({ where: { id, statut: { in: ["ENVOYE", "BROUILLON"] } }, data: { statut: "REJETE", motifRejet: motif } });
  if (r.count === 0) throw new ApiError(409, "Seul un devis envoyé peut être rejeté", "STATUT_INVALIDE");
}

export interface ValidationInput {
  mecanicienId?: string | null;
  rdv?: { debut: string; fin: string } | null;
}

/**
 * Validation transactionnelle (tout ou rien) :
 *  1. passage du devis en VALIDE en premier (verrouille la ligne : une seule validation concurrente aboutit) ;
 *  2. décrémentation du stock, même s'il est insuffisant (le stock devient négatif ; les pénuries sont renvoyées
 *     pour affichage), puis bon de commande automatique pour les pièces au seuil d'alerte si le devis prend le seuil en compte ;
 *  3. devis mécanique : rendez-vous au planning (technicien + créneau obligatoires, conflit → refus) et création de l'OR ;
 *     devis pièces : création du bon de livraison « en attente ».
 */
export async function validerDevis(id: string, input: ValidationInput = {}) {
  return db.$transaction(async (tx) => {
    const devis = await tx.devis.findUnique({ where: { id }, include: { lignes: { orderBy: { position: "asc" } }, client: true } });
    if (!devis) throw new ApiError(404, "Devis introuvable", "INTROUVABLE");
    if (devis.statut !== "ENVOYE" && devis.statut !== "BROUILLON") throw new ApiError(409, "Ce devis ne peut pas être validé", "STATUT_INVALIDE");

    const mecanique = devis.type === "MECANIQUE";
    if (mecanique) {
      if (!input.mecanicienId) throw new ApiError(400, "Choisissez le technicien", "TECHNICIEN_REQUIS");
      if (!input.rdv) throw new ApiError(400, "Indiquez la date et l'heure du rendez-vous", "RDV_REQUIS");
      if (!devis.vehiculeId) throw new ApiError(400, "Ce devis n'a pas de véhicule", "VEHICULE_REQUIS");
      const m = await tx.user.findUnique({ where: { id: input.mecanicienId }, select: { role: true, isActive: true } });
      if (!m || !m.isActive || m.role !== "MECANICIEN") throw new ApiError(400, "Technicien invalide", "MECANICIEN_INVALIDE");
    }

    const r = await tx.devis.updateMany({ where: { id, statut: { in: ["ENVOYE", "BROUILLON"] } }, data: { statut: "VALIDE" } });
    if (r.count === 0) throw new ApiError(409, "Ce devis a déjà été traité", "STATUT_INVALIDE");

    const demandes = quantitesParPiece(devis.lignes.map((l) => ({ type: l.type, pieceId: l.pieceId, quantite: Number(l.quantite), composition: l.composition })));
    const penuries = await verifierStock(tx, demandes);

    // Décrémentation atomique (ordre déterministe : pas d'interblocage). Le stock peut devenir négatif.
    for (const [pieceId, qte] of [...demandes.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      await tx.$executeRaw`UPDATE "Piece" SET stock = stock - ${qte}, "updatedAt" = NOW() WHERE id = ${pieceId}`;
    }
    const reappro = devis.priseEnCompteSeuil ? await verifierReapprovisionnement(tx, [...demandes.keys()]) : [];

    let ordre: { id: string; numero: string } | null = null;
    let bonLivraison: { id: string; numero: string } | null = null;
    let rdvId: string | null = null;

    if (mecanique) {
      const rdv = await enregistrerRdvTx(tx, {
        clientId: devis.clientId,
        vehiculeId: devis.vehiculeId!,
        userId: input.mecanicienId!,
        devisId: devis.id,
        debut: input.rdv!.debut,
        fin: input.rdv!.fin,
        motif: `Devis ${devis.numero}`,
      });
      rdvId = rdv.id;
      const numero = await prochainNumero(tx, "ORDRE");
      const taches = devis.lignes
        .filter((l) => l.type === "MAIN_OEUVRE" || l.type === "FORFAIT")
        .map((l, i) => ({ designation: l.designation, dureeHeures: l.type === "MAIN_OEUVRE" ? Number(l.quantite) : 0, position: i }));
      ordre = await tx.ordreReparation.create({
        data: { numero, devisId: devis.id, userId: input.mecanicienId!, taches: { create: taches } },
        select: { id: true, numero: true },
      });
    } else {
      const lignesBl = devis.lignes.filter((l) => l.type === "PIECE");
      if (lignesBl.length > 0) {
        const numero = await prochainNumero(tx, "BL");
        bonLivraison = await tx.bonLivraison.create({
          data: {
            numero,
            clientId: devis.clientId,
            devisId: devis.id,
            lignes: { create: lignesBl.map((l) => ({ pieceId: l.pieceId, designation: l.designation, quantite: Math.max(1, Math.round(Number(l.quantite))) })) },
          },
          select: { id: true, numero: true },
        });
      }
    }

    return { id, ordre, bonLivraison, rdvId, reappro, penuries };
  });
}

/** Réservé à l'admin : remet un devis « Envoyé » (restaure le stock, retire l'OR, le rendez-vous et le bon de livraison non traités). */
export async function rouvrirDevis(id: string) {
  return db.$transaction(async (tx) => {
    const devis = await tx.devis.findUnique({ where: { id }, include: { lignes: true, ordre: true, facture: { select: { id: true } }, bonLivraison: true } });
    if (!devis) throw new ApiError(404, "Devis introuvable", "INTROUVABLE");
    if (devis.statut === "ENVOYE" || devis.statut === "BROUILLON") return { id };
    if (devis.facture) throw new ApiError(409, "Ce devis est déjà facturé", "DEJA_FACTURE");
    if (devis.statut === "VALIDE") {
      if (devis.ordre && devis.ordre.statut !== "EN_ATTENTE_SIGNATURE") {
        throw new ApiError(409, "L'ordre de réparation est déjà signé ou en cours", "OR_EN_COURS");
      }
      if (devis.bonLivraison && (devis.bonLivraison.statut !== "EN_ATTENTE" || devis.bonLivraison.factureId)) {
        throw new ApiError(409, "Le bon de livraison est déjà préparé, livré ou facturé", "BL_PRET");
      }
      const demandes = quantitesParPiece(devis.lignes.map((l) => ({ type: l.type, pieceId: l.pieceId, quantite: Number(l.quantite), composition: l.composition })));
      for (const [pieceId, qte] of demandes) {
        await tx.$executeRaw`UPDATE "Piece" SET stock = stock + ${qte}, "updatedAt" = NOW() WHERE id = ${pieceId}`;
      }
      if (devis.ordre) await tx.ordreReparation.delete({ where: { id: devis.ordre.id } });
      if (devis.bonLivraison) await tx.bonLivraison.delete({ where: { id: devis.bonLivraison.id } });
      await tx.rendezVous.deleteMany({ where: { devisId: id, statut: { in: ["PLANIFIE", "CONFIRME"] } } });
    }
    await tx.devis.update({ where: { id }, data: { statut: "ENVOYE", motifRejet: null } });
    return { id };
  });
}

/** Lecture d'un devis avec marges visibles uniquement pour l'admin. */
export async function lireDevis(id: string, user: PermissionUser) {
  const d = await db.devis.findUnique({
    where: { id },
    include: {
      client: true,
      vehicule: true,
      user: { select: { firstName: true, lastName: true } },
      lignes: { orderBy: { position: "asc" }, include: { piece: { select: { reference: true, prixAchatHT: true, stock: true, seuilAlerte: true, alerteActive: true } } } },
      ordre: { select: { id: true, numero: true, statut: true } },
      facture: { select: { id: true, numero: true } },
      bonLivraison: { select: { id: true, numero: true, statut: true, factureId: true } },
    },
  });
  if (!d) return null;
  const marges = canSeeMargins(user);
  const lignes = d.lignes.map((l) => {
    const pu = Number(l.prixUnitaireHT);
    const achat = l.piece ? Number(l.piece.prixAchatHT) : null;
    return {
      id: l.id,
      type: l.type,
      designation: l.designation,
      description: l.description,
      section: l.section,
      quantite: Number(l.quantite),
      prixUnitaireHT: pu,
      prixUnitaireTTC: prixUnitaireTTC({ prixUnitaireHT: pu, prixUnitaireTTC: l.prixUnitaireTTC !== null ? Number(l.prixUnitaireTTC) : null, tvaRate: Number(l.tvaRate) }),
      prixCatalogueHT: l.prixCatalogueHT !== null ? Number(l.prixCatalogueHT) : null,
      tvaRate: Number(l.tvaRate),
      totalHT: Number(l.totalHT),
      pieceId: l.pieceId,
      reference: l.piece?.reference ?? null,
      stock: l.piece?.stock ?? null,
      // Alerte désactivée sur la pièce : pas de seuil transmis à l'éditeur.
      seuilAlerte: l.piece?.alerteActive ? l.piece.seuilAlerte : null,
      tarifId: l.tarifId,
      piecesComprises: lireComposition(l.composition).filter((p) => !p.descriptif),
      piecesDescriptif: lireComposition(l.composition).filter((p) => p.descriptif),
      ...(marges && achat !== null ? { prixAchatHT: achat, margeHT: Math.round((Number(l.totalHT) - achat * Number(l.quantite)) * 100) / 100 } : {}),
    };
  });
  return {
    id: d.id,
    numero: d.numero,
    type: d.type,
    statut: d.statut,
    motifRejet: d.motifRejet,
    dateCreation: d.dateCreation,
    dateValidite: d.dateValidite,
    remisePro: Number(d.remisePro),
    priseEnCompteSeuil: d.priseEnCompteSeuil,
    totalHT: Number(d.totalHT),
    totalTVA: Number(d.totalTVA),
    totalTTC: Number(d.totalTTC),
    remise: lireRemiseGlobale(d),
    remiseMontant: Number(d.remiseGlobaleMontant),
    /** Totaux avant remise globale (recalculés depuis les lignes ; égaux aux totaux sans remise). */
    totauxAvantRemise: d.totalHTAvantRemise !== null ? calculerTotaux(lignes) : { totalHT: Number(d.totalHT), totalTVA: Number(d.totalTVA), totalTTC: Number(d.totalTTC) },
    client: d.client,
    vehicule: d.vehicule,
    auteur: `${d.user.firstName} ${d.user.lastName}`,
    kilometrage: d.kilometrage,
    ordre: d.ordre,
    facture: d.facture,
    bonLivraison: d.bonLivraison,
    lignes,
  };
}

/**
 * Suppression d'un brouillon (jamais envoyé ni validé). Le numéro n'est pas réutilisé ; un rendez-vous rattaché le reste
 * sans devis ; une demande « devis à traiter » d'origine revient dans « À traiter ».
 */
export async function supprimerDevisBrouillon(id: string) {
  const r = await db.devis.deleteMany({ where: { id, statut: "BROUILLON" } });
  if (r.count === 0) {
    const d = await db.devis.findUnique({ where: { id }, select: { statut: true } });
    if (!d) throw new ApiError(404, "Devis introuvable", "INTROUVABLE");
    throw new ApiError(409, "Seul un brouillon peut être supprimé", "STATUT_INVALIDE");
  }
  return { id };
}
