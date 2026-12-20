import "server-only";
import { db } from "@/lib/db";
import { nomClient } from "@/lib/format";

export interface PieceACommander {
  pieceId: string;
  reference: string;
  nom: string;
  /** Manquante : stock négatif (due à un client) ; quantité manquante. Autre : quantité restant à recevoir. */
  quantite: number;
  /** Pièces à commander (bon) où figure la pièce, s'il y en a. */
  commande: { id: string; numero: string } | null;
  /** Prochain rendez-vous à venir d'un devis validé qui contient la pièce. */
  rdv: { debut: Date; client: string | null; vehicule: string | null } | null;
}

/**
 * Tableau de bord : d'abord les pièces MANQUANTES pour un client (stock négatif après un devis validé), puis les
 * autres pièces à commander (en attente de réception). Chacune avec le prochain rendez-vous à venir d'un devis
 * validé qui l'utilise : à commander en priorité.
 */
export async function piecesACommander(limite = 8, now = new Date()): Promise<{ manquantes: PieceACommander[]; autres: PieceACommander[] }> {
  const [negatives, lignesBc] = await Promise.all([
    db.piece.findMany({ where: { isActive: true, stock: { lt: 0 } }, orderBy: { stock: "asc" }, take: 50, select: { id: true, reference: true, nom: true, stock: true } }),
    db.ligneBonCommande.findMany({
      where: { bonCommande: { statut: { in: ["EN_ATTENTE", "RECEPTIONNEE_PARTIELLE"] } } },
      orderBy: { bonCommande: { createdAt: "asc" } },
      take: 200,
      select: { pieceId: true, quantite: true, quantiteRecue: true, piece: { select: { reference: true, nom: true } }, bonCommande: { select: { id: true, numero: true } } },
    }),
  ]);
  const commandeDe = new Map<string, { id: string; numero: string }>();
  const resteDe = new Map<string, { reference: string; nom: string; quantite: number; commande: { id: string; numero: string } }>();
  for (const l of lignesBc) {
    const reste = l.quantite - l.quantiteRecue;
    if (reste <= 0) continue;
    if (!commandeDe.has(l.pieceId)) commandeDe.set(l.pieceId, l.bonCommande);
    const r = resteDe.get(l.pieceId);
    if (r) r.quantite += reste;
    else resteDe.set(l.pieceId, { reference: l.piece.reference, nom: l.piece.nom, quantite: reste, commande: l.bonCommande });
  }
  const idsNeg = new Set(negatives.map((p) => p.id));
  const autresIds = [...resteDe.keys()].filter((id) => !idsNeg.has(id));
  const rdvs = await prochainsRdv([...idsNeg, ...autresIds], now);

  const manquantes = negatives.slice(0, limite).map((p) => ({ pieceId: p.id, reference: p.reference, nom: p.nom, quantite: -p.stock, commande: commandeDe.get(p.id) ?? null, rdv: rdvs.get(p.id) ?? null }));
  const autres = autresIds
    .map((id) => ({ pieceId: id, ...resteDe.get(id)!, rdv: rdvs.get(id) ?? null }))
    // Les pièces attendues par un client avec rendez-vous d'abord, par date.
    .sort((a, b) => (a.rdv ? a.rdv.debut.getTime() : Infinity) - (b.rdv ? b.rdv.debut.getTime() : Infinity))
    .slice(0, limite);
  return { manquantes, autres };
}

/** Prochain rendez-vous à venir (planifié ou confirmé) d'un devis validé contenant chaque pièce (ligne ou pièce comprise). */
async function prochainsRdv(pieceIds: string[], now: Date) {
  const out = new Map<string, PieceACommander["rdv"]>();
  if (pieceIds.length === 0) return out;
  const rdvs = await db.rendezVous.findMany({
    where: { debut: { gte: now }, statut: { in: ["PLANIFIE", "CONFIRME"] }, devis: { statut: "VALIDE" } },
    orderBy: { debut: "asc" },
    take: 300,
    select: {
      debut: true,
      client: { select: { type: true, firstName: true, lastName: true, companyName: true } },
      vehicule: { select: { marque: true, modele: true, immatriculation: true } },
      devis: { select: { lignes: { select: { pieceId: true, composition: true } } } },
    },
  });
  const voulues = new Set(pieceIds);
  for (const r of rdvs) {
    const pieces = new Set<string>();
    for (const l of r.devis?.lignes ?? []) {
      if (l.pieceId) pieces.add(l.pieceId);
      if (Array.isArray(l.composition)) for (const c of l.composition as { pieceId?: unknown }[]) if (typeof c?.pieceId === "string") pieces.add(c.pieceId);
    }
    for (const id of pieces) {
      if (!voulues.has(id) || out.has(id)) continue;
      out.set(id, { debut: r.debut, client: r.client ? nomClient(r.client) : null, vehicule: r.vehicule ? `${r.vehicule.marque} ${r.vehicule.modele} · ${r.vehicule.immatriculation}` : null });
    }
  }
  return out;
}
