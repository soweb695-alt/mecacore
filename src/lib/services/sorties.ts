import "server-only";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { can, type PermissionUser } from "@/lib/permissions";
import { verifierReapprovisionnement } from "@/lib/services/reappro";
import type { SortieInput } from "@/lib/validators/sortie";

/**
 * Sortie de pièces pour le garage (nettoyant freins, chiffons…), sans facturation. Le stock baisse même s'il devient
 * négatif (alerte renvoyée) ; sous le seuil d'alerte, la pièce part dans « Pièces à commander » (commande automatique).
 * Un ordre de réparation peut être indiqué pour mémoire (un technicien : seulement les siens).
 */
export async function sortirPiece(user: PermissionUser, input: SortieInput) {
  return db.$transaction(async (tx) => {
    const piece = await tx.piece.findUnique({ where: { id: input.pieceId }, select: { id: true, isActive: true, reference: true, nom: true } });
    if (!piece || !piece.isActive) throw new ApiError(404, "Pièce introuvable", "INTROUVABLE");
    if (input.ordreId) {
      const o = await tx.ordreReparation.findUnique({ where: { id: input.ordreId }, select: { userId: true } });
      if (!o || !can(user, "read", "ordre", o.userId)) throw new ApiError(400, "Ordre de réparation introuvable", "ORDRE_INVALIDE");
    }
    const maj = await tx.piece.update({ where: { id: piece.id }, data: { stock: { decrement: input.quantite } }, select: { stock: true, seuilAlerte: true, alerteActive: true } });
    const s = await tx.sortieStock.create({
      data: { pieceId: piece.id, quantite: input.quantite, motif: input.motif?.trim() || null, ordreId: input.ordreId ?? null, userId: user.id },
      select: { id: true },
    });
    const commandes = await verifierReapprovisionnement(tx, [piece.id]);
    return {
      id: s.id,
      reference: piece.reference,
      nom: piece.nom,
      stock: maj.stock,
      /** Stock passé sous zéro : la sortie est enregistrée, à recommander. */
      negatif: maj.stock < 0,
      sousSeuil: maj.alerteActive && maj.seuilAlerte > 0 && maj.stock <= maj.seuilAlerte,
      commandes: commandes.map((c) => c.numero),
    };
  });
}

const PAR_PAGE = 50;

/** Historique des sorties (Magasin, administrateur : toutes ; technicien : les siennes). */
export async function listerSorties(user: PermissionUser, page = 1) {
  const where = user.role === "MECANICIEN" ? { userId: user.id } : {};
  const [total, items] = await Promise.all([
    db.sortieStock.count({ where }),
    db.sortieStock.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      select: {
        id: true,
        quantite: true,
        motif: true,
        createdAt: true,
        piece: { select: { id: true, reference: true, nom: true } },
        ordre: { select: { id: true, numero: true } },
        user: { select: { firstName: true, lastName: true } },
      },
    }),
  ]);
  return { total, page, parPage: PAR_PAGE, items };
}

/** Recherche de pièces pour une sortie : référence, nom et stock, jamais de prix (accessible à l'atelier). */
export async function piecesPourSortie(q: string) {
  const t = q.trim();
  return db.piece.findMany({
    where: { isActive: true, ...(t ? { OR: [{ reference: { contains: t, mode: "insensitive" } }, { nom: { contains: t, mode: "insensitive" } }, { referencesCroisees: { has: t.toUpperCase() } }] } : {}) },
    orderBy: [{ nom: "asc" }],
    take: 20,
    select: { id: true, reference: true, nom: true, stock: true },
  });
}

/** Ordres de réparation en cours, à indiquer sur une sortie (un technicien : les siens). */
export async function ordresPourSortie(user: PermissionUser) {
  return db.ordreReparation.findMany({
    where: { statut: { in: ["SIGNE", "EN_COURS", "EN_ATTENTE_SIGNATURE", "A_TRAITER_MAGASIN"] }, ...(user.role === "MECANICIEN" ? { userId: user.id } : {}) },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, numero: true, devis: { select: { vehicule: { select: { marque: true, modele: true, immatriculation: true } } } } },
  });
}
