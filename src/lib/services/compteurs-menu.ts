import "server-only";
import { db } from "@/lib/db";
import { can, type PermissionUser } from "@/lib/permissions";
import { piecesAPreparer } from "@/lib/services/a-preparer";
import { compterAlertes } from "@/lib/services/pieces";

export type TonBadge = "danger" | "warn" | "info";
export type CompteursMenu = Record<string, { n: number; ton: TonBadge; libelle: string }>;

const pl = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Compteurs du menu de gauche (ce qui attend) : seulement pour les menus que l'utilisateur voit. L'atelier n'en a pas.
 * Devis à traiter, fiches d'atelier à traiter, factures impayées, pièces à préparer (pas encore imprimées), pièces à
 * commander (pas encore commandées), consignes à récupérer, pièces sous le seuil d'alerte.
 */
export async function compteursMenu(user: PermissionUser): Promise<CompteursMenu> {
  if (user.role === "MECANICIEN") return {};
  const si = <T,>(ok: boolean, f: () => Promise<T>, defaut: T) => (ok ? f() : Promise.resolve(defaut));
  const [devis, fiches, impayees, preparer, aCommander, consignes, alertes, livraisons] = await Promise.all([
    si(can(user, "read", "devis"), () => db.demandeDevis.count({ where: { devisId: null } }), 0),
    si(can(user, "read", "ordre"), () => db.ordreReparation.count({ where: { statut: "A_TRAITER_MAGASIN" } }), 0),
    si(can(user, "read", "facture"), () => db.facture.count({ where: { statut: "IMPAYEE" } }), 0),
    si(can(user, "read", "bonLivraison"), async () => { const p = await piecesAPreparer(); return p.mecanique.length + p.vente.length; }, 0),
    si(can(user, "read", "bonCommande"), async () => (await db.ligneBonCommande.findMany({ where: { commandeeLe: null, bonCommande: { statut: { in: ["EN_ATTENTE", "RECEPTIONNEE_PARTIELLE"] } } }, select: { quantite: true, quantiteRecue: true } })).filter((l) => l.quantiteRecue < l.quantite).length, 0),
    si(can(user, "read", "retour"), () => db.retourPiece.count({ where: { type: "CONSIGNE", statut: "EN_ATTENTE" } }), 0),
    si(can(user, "read", "piece"), () => compterAlertes(), 0),
    si(can(user, "read", "bonLivraison"), () => db.bonLivraison.count({ where: { statut: { in: ["EN_ATTENTE", "PRETE"] } } }), 0),
  ]);
  const totalPiecesLivraisons = aCommander + preparer + livraisons + consignes;
  return {
    "/devis": { n: devis, ton: "warn", libelle: pl(devis, "devis à traiter", "devis à traiter") },
    "/ordres-reparation": { n: fiches, ton: "info", libelle: pl(fiches, "ordre de réparation à traiter", "ordres de réparation à traiter") },
    "/factures": { n: impayees, ton: "danger", libelle: pl(impayees, "facture impayée", "factures impayées") },
    "/pieces-a-preparer": { n: preparer, ton: "warn", libelle: pl(preparer, "préparation à faire", "préparations à faire") },
    "/bons-livraison": { n: aCommander, ton: "danger", libelle: pl(aCommander, "pièce à commander", "pièces à commander") },
    "/retours": { n: consignes, ton: "info", libelle: pl(consignes, "consigne à récupérer", "consignes à récupérer") },
    // Pièces & Livraisons : total des 4 onglets (rouge s'il reste des pièces à commander).
    "/pieces-livraisons": { n: totalPiecesLivraisons, ton: aCommander > 0 ? "danger" : preparer > 0 ? "warn" : "info", libelle: [pl(aCommander, "pièce à commander", "pièces à commander"), pl(preparer, "préparation à faire", "préparations à faire"), pl(livraisons, "bon de livraison en cours", "bons de livraison en cours"), pl(consignes, "consigne à récupérer", "consignes à récupérer")].join(", ") },
    "/stock": { n: alertes, ton: "danger", libelle: pl(alertes, "pièce sous le seuil d'alerte", "pièces sous le seuil d'alerte") },
  };
}
