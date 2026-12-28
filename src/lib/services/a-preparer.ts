import "server-only";
import { lireComposition } from "@/lib/composition";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { nomClient } from "@/lib/format";


export interface PieceAPreparer {
  reference: string;
  nom: string;
  quantite: number;
  /** Quantité qui manque encore dans le stock (stock négatif). */
  manque: number;
}

export interface APreparer {
  id: string;
  numero: string;
  /** Rendez-vous (mécanique) ou date du bon (vente de pièces). */
  pour: Date | null;
  client: string;
  vehicule: string | null;
  pieces: PieceAPreparer[];
  imprimeLe: Date | null;
  /** Null : à préparer. */
  statut: "EN_COURS" | null;
}

/** Une ligne reste tant qu'elle n'est pas « Préparé ». */
const pasPrepare = { OR: [{ preparationStatut: null }, { preparationStatut: "EN_COURS" as const }] };

/**
 * Pièces à préparer : à gauche les OR des devis mécaniques validés (avant la fin des travaux), à droite les bons de
 * livraison en attente (vente de pièces). Le plus urgent en haut ; une ligne « Préparé » quitte la liste.
 */
export async function piecesAPreparer(): Promise<{ mecanique: APreparer[]; vente: APreparer[] }> {
  const [ordres, bons] = await Promise.all([
    db.ordreReparation.findMany({
      where: { statut: { in: ["EN_ATTENTE_SIGNATURE", "SIGNE", "EN_COURS"] }, ...pasPrepare },
      take: 200,
      select: {
        id: true,
        numero: true,
        preparationImprimeeLe: true,
        preparationStatut: true,
        devis: {
          select: {
            client: { select: { type: true, firstName: true, lastName: true, companyName: true } },
            vehicule: { select: { marque: true, modele: true, immatriculation: true } },
            lignes: { select: { type: true, pieceId: true, designation: true, quantite: true, composition: true } },
            rendezVous: { where: { statut: { in: ["PLANIFIE", "CONFIRME"] } }, orderBy: { debut: "asc" }, take: 1, select: { debut: true } },
          },
        },
      },
    }),
    db.bonLivraison.findMany({
      where: { statut: "EN_ATTENTE", ...pasPrepare },
      take: 200,
      select: {
        id: true,
        numero: true,
        dateLivraison: true,
        preparationImprimeeLe: true,
        preparationStatut: true,
        client: { select: { type: true, firstName: true, lastName: true, companyName: true } },
        lignes: { select: { pieceId: true, designation: true, quantite: true } },
      },
    }),
  ]);

  const ids = new Set<string>();
  for (const o of ordres) for (const l of o.devis.lignes) {
    if (l.type === "PIECE" && l.pieceId) ids.add(l.pieceId);
    for (const p of lireComposition(l.composition)) ids.add(p.pieceId);
  }
  for (const b of bons) for (const l of b.lignes) if (l.pieceId) ids.add(l.pieceId);
  const stock = new Map((await db.piece.findMany({ where: { id: { in: [...ids] } }, select: { id: true, reference: true, nom: true, stock: true } })).map((p) => [p.id, p]));

  /** Pièces regroupées par référence, avec ce qui manque encore au stock. */
  const regrouper = (ls: { pieceId: string | null; designation: string; quantite: number }[]) => {
    const m = new Map<string, PieceAPreparer>();
    for (const l of ls) {
      const p = l.pieceId ? stock.get(l.pieceId) : undefined;
      const cle = l.pieceId ?? `libre:${l.designation}`;
      const e = m.get(cle) ?? { reference: p?.reference ?? "", nom: p?.nom ?? l.designation, quantite: 0, manque: 0 };
      e.quantite += l.quantite;
      m.set(cle, e);
    }
    for (const [cle, e] of m) {
      const p = stock.get(cle);
      if (p && p.stock < 0) e.manque = Math.min(e.quantite, -p.stock);
    }
    return [...m.values()];
  };

  const mecanique = ordres
    .map((o): APreparer => ({
      id: o.id,
      numero: o.numero,
      pour: o.devis.rendezVous[0]?.debut ?? null,
      client: nomClient(o.devis.client),
      vehicule: o.devis.vehicule ? `${o.devis.vehicule.marque} ${o.devis.vehicule.modele} · ${o.devis.vehicule.immatriculation}` : null,
      imprimeLe: o.preparationImprimeeLe,
      statut: o.preparationStatut === "EN_COURS" ? "EN_COURS" : null,
      pieces: regrouper(
        o.devis.lignes.flatMap((l) => [
          ...(l.type === "PIECE" && l.pieceId ? [{ pieceId: l.pieceId, designation: l.designation, quantite: Number(l.quantite) }] : []),
          ...lireComposition(l.composition).map((p) => ({ pieceId: p.pieceId, designation: p.nom, quantite: p.quantite * Number(l.quantite) })),
        ]),
      ),
    }))
    .filter((o) => o.pieces.length > 0);
  const vente = bons
    .map((b): APreparer => ({
      id: b.id,
      numero: b.numero,
      pour: b.dateLivraison,
      client: b.client ? nomClient(b.client) : "Client",
      vehicule: null,
      imprimeLe: b.preparationImprimeeLe,
      statut: b.preparationStatut === "EN_COURS" ? "EN_COURS" : null,
      pieces: regrouper(b.lignes.map((l) => ({ pieceId: l.pieceId, designation: l.designation || "Pièce", quantite: l.quantite }))),
    }))
    .filter((b) => b.pieces.length > 0);
  // Le plus urgent en haut ; sans date à la fin.
  const parDate = (a: APreparer, b: APreparer) => (a.pour?.getTime() ?? Infinity) - (b.pour?.getTime() ?? Infinity);
  return { mecanique: mecanique.sort(parDate), vente: vente.sort(parDate) };
}

/**
 * Menu « Action » de Pièces à préparer : impression (date retenue, la ligne reste), « En cours de préparation », ou
 * « Préparé » (après confirmation) : la ligne quitte la liste.
 */
export async function marquerPreparation(type: "OR" | "BL", id: string, action: "imprime" | "en-cours" | "prepare") {
  const now = new Date();
  const data =
    action === "imprime" ? { preparationImprimeeLe: now } : action === "en-cours" ? { preparationStatut: "EN_COURS" as const, preparationLe: now } : { preparationStatut: "PREPARE" as const, preparationLe: now };
  // L'impression garde sa première date.
  const where = action === "imprime" ? { id, preparationImprimeeLe: null } : { id };
  const r = type === "OR" ? await db.ordreReparation.updateMany({ where, data }) : await db.bonLivraison.updateMany({ where, data });
  if (r.count === 0) {
    const existe = type === "OR" ? await db.ordreReparation.count({ where: { id } }) : await db.bonLivraison.count({ where: { id } });
    if (!existe) throw new ApiError(404, "Document introuvable", "INTROUVABLE");
  }
  return { id };
}
