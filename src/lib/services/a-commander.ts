import "server-only";
import { db } from "@/lib/db";
import { nomClient } from "@/lib/format";

/** Commande en cours de la pièce : « Commandée » (avec livraison prévue, YYYY-MM-DD) ou encore à commander. */
type Commande = { id: string; numero: string; commandee: boolean; livraison: string | null } | null;
type Rdv = { debut: Date } | null;

/** Pièce manquante pour un devis validé (stock négatif). */
export interface PieceDevis {
  pieceId: string;
  reference: string;
  nom: string;
  /** Quantité manquante (stock négatif). */
  quantite: number;
  /** Devis validé concerné : celui dont le rendez-vous est le plus proche. */
  devis: { id: string; numero: string };
  /** Autres devis validés en cours qui utilisent aussi la pièce. */
  autresDevis: number;
  client: string;
  vehicule: string | null;
  rdv: Rdv;
  commande: Commande;
}

export type OriginePiece = "SORTIE_GARAGE" | "SEUIL" | "MANUELLE" | "STOCK_NEGATIF";

/** Autre pièce à commander : sans devis validé en cours qui l'attend. */
export interface PieceAutre {
  pieceId: string;
  reference: string;
  nom: string;
  /** Quantité restant à recevoir (ou manquante si le stock est négatif sans commande). */
  quantite: number;
  origine: OriginePiece;
  commande: Commande;
}

/** Une sortie pour le garage et la commande automatique qu'elle déclenche sont enregistrées ensemble. */
const ECART_SORTIE_MS = 60_000;

/**
 * Tableau de bord : d'abord les pièces qui MANQUENT pour un devis validé (stock négatif), le rendez-vous le plus proche
 * en tête ; puis les autres pièces à commander (sortie pour le garage, seuil d'alerte, commande faite à la main…).
 * Un devis non validé ne fait jamais bouger le stock ni les commandes : ses pièces n'apparaissent pas ici.
 */
export async function piecesACommander(limite = 8, now = new Date()): Promise<{ devis: PieceDevis[]; autres: PieceAutre[] }> {
  const [negatives, lignesBc] = await Promise.all([
    db.piece.findMany({ where: { isActive: true, stock: { lt: 0 } }, orderBy: { stock: "asc" }, take: 100, select: { id: true, reference: true, nom: true, stock: true } }),
    db.ligneBonCommande.findMany({
      where: { bonCommande: { statut: { in: ["EN_ATTENTE", "RECEPTIONNEE_PARTIELLE"] } } },
      orderBy: { bonCommande: { createdAt: "asc" } },
      take: 300,
      select: {
        pieceId: true,
        quantite: true,
        quantiteRecue: true,
        commandeeLe: true,
        livraisonPrevue: true,
        piece: { select: { reference: true, nom: true } },
        bonCommande: { select: { id: true, numero: true, automatique: true, createdAt: true } },
      },
    }),
  ]);

  // Commande en cours par pièce (la plus ancienne) et quantité restant à recevoir.
  const commandes = new Map<string, { reference: string; nom: string; reste: number; commandee: boolean; livraison: string | null; bc: { id: string; numero: string; automatique: boolean; createdAt: Date } }>();
  for (const l of lignesBc) {
    const reste = l.quantite - l.quantiteRecue;
    if (reste <= 0) continue;
    const c = commandes.get(l.pieceId);
    if (c) c.reste += reste;
    else commandes.set(l.pieceId, { reference: l.piece.reference, nom: l.piece.nom, reste, commandee: !!l.commandeeLe, livraison: l.livraisonPrevue ? l.livraisonPrevue.toISOString().slice(0, 10) : null, bc: l.bonCommande });
  }
  const commandeDe = (id: string): Commande => {
    const c = commandes.get(id);
    return c ? { id: c.bc.id, numero: c.bc.numero, commandee: c.commandee, livraison: c.livraison } : null;
  };

  const besoins = await devisValidesEnCours(negatives.map((p) => p.id), now);
  const devis: PieceDevis[] = [];
  const sansDevis: typeof negatives = [];
  for (const p of negatives) {
    const liste = besoins.get(p.id);
    if (!liste?.length) {
      sansDevis.push(p);
      continue;
    }
    const d = liste[0];
    devis.push({ pieceId: p.id, reference: p.reference, nom: p.nom, quantite: -p.stock, devis: { id: d.id, numero: d.numero }, autresDevis: liste.length - 1, client: d.client, vehicule: d.vehicule, rdv: d.rdv, commande: commandeDe(p.id) });
  }
  // Le rendez-vous le plus proche d'abord ; sans rendez-vous ensuite.
  devis.sort((a, b) => (a.rdv ? a.rdv.debut.getTime() : Infinity) - (b.rdv ? b.rdv.debut.getTime() : Infinity));

  const dansDevis = new Set(devis.map((p) => p.pieceId));
  const sortiesGarage = await sortiesAvantCommande([...commandes].filter(([id, c]) => !dansDevis.has(id) && c.bc.automatique).map(([id, c]) => ({ pieceId: id, le: c.bc.createdAt })));
  const autres: PieceAutre[] = [];
  for (const [pieceId, c] of commandes) {
    if (dansDevis.has(pieceId)) continue;
    autres.push({ pieceId, reference: c.reference, nom: c.nom, quantite: c.reste, origine: !c.bc.automatique ? "MANUELLE" : sortiesGarage.has(pieceId) ? "SORTIE_GARAGE" : "SEUIL", commande: commandeDe(pieceId) });
  }
  // Stock négatif sans devis validé en cours ni commande (facture manuelle, sortie sans seuil d'alerte…).
  for (const p of sansDevis) if (!commandes.has(p.id)) autres.push({ pieceId: p.id, reference: p.reference, nom: p.nom, quantite: -p.stock, origine: "STOCK_NEGATIF", commande: null });

  return { devis: devis.slice(0, limite), autres: autres.slice(0, limite) };
}

/**
 * Devis VALIDÉS en cours (pas encore facturés : sans facture ou facture brouillon) qui utilisent chaque pièce (ligne ou
 * pièce comprise dans une prestation), triés par prochain rendez-vous à venir (sans rendez-vous à la fin).
 */
async function devisValidesEnCours(pieceIds: string[], now: Date) {
  const out = new Map<string, { id: string; numero: string; client: string; vehicule: string | null; rdv: Rdv }[]>();
  if (pieceIds.length === 0) return out;
  const liste = await db.devis.findMany({
    where: { statut: "VALIDE", OR: [{ facture: null }, { facture: { statut: "BROUILLON" } }] },
    orderBy: { createdAt: "asc" },
    take: 300,
    select: {
      id: true,
      numero: true,
      client: { select: { type: true, firstName: true, lastName: true, companyName: true } },
      vehicule: { select: { marque: true, modele: true, immatriculation: true } },
      lignes: { select: { pieceId: true, composition: true } },
      rendezVous: { where: { debut: { gte: now }, statut: { in: ["PLANIFIE", "CONFIRME"] } }, orderBy: { debut: "asc" }, take: 1, select: { debut: true } },
    },
  });
  const voulues = new Set(pieceIds);
  for (const d of liste) {
    const pieces = new Set<string>();
    for (const l of d.lignes) {
      if (l.pieceId) pieces.add(l.pieceId);
      if (Array.isArray(l.composition)) for (const c of l.composition as { pieceId?: unknown }[]) if (typeof c?.pieceId === "string") pieces.add(c.pieceId);
    }
    const info = {
      id: d.id,
      numero: d.numero,
      client: nomClient(d.client),
      vehicule: d.vehicule ? `${d.vehicule.marque} ${d.vehicule.modele} · ${d.vehicule.immatriculation}` : null,
      rdv: d.rendezVous[0] ? { debut: d.rendezVous[0].debut } : null,
    };
    for (const id of pieces) if (voulues.has(id)) out.set(id, [...(out.get(id) ?? []), info]);
  }
  for (const l of out.values()) l.sort((a, b) => (a.rdv ? a.rdv.debut.getTime() : Infinity) - (b.rdv ? b.rdv.debut.getTime() : Infinity));
  return out;
}

/** Pièces dont la commande automatique suit une sortie pour le garage (même enregistrement). */
async function sortiesAvantCommande(cibles: { pieceId: string; le: Date }[]) {
  const out = new Set<string>();
  if (cibles.length === 0) return out;
  const sorties = await db.sortieStock.findMany({ where: { pieceId: { in: cibles.map((c) => c.pieceId) } }, select: { pieceId: true, createdAt: true } });
  for (const c of cibles) if (sorties.some((s) => s.pieceId === c.pieceId && Math.abs(s.createdAt.getTime() - c.le.getTime()) <= ECART_SORTIE_MS)) out.add(c.pieceId);
  return out;
}

/** Libellé de l'origine d'une autre pièce à commander. */
export const LIBELLE_ORIGINE: Record<OriginePiece, string> = {
  SORTIE_GARAGE: "Sortie pour le garage",
  SEUIL: "Seuil d'alerte atteint",
  MANUELLE: "Commande faite à la main",
  STOCK_NEGATIF: "Stock négatif, pas encore commandée",
};
