// Pièces comprises dans un forfait (copie figée sur les lignes de devis et de facture). Module pur.

export interface PieceComprise {
  pieceId: string;
  reference: string;
  nom: string;
  /** Quantité pour un forfait (multipliée par la quantité de la ligne). */
  quantite: number;
  /** Pièce rattachée à la main depuis le descriptif de la ligne (et non issue du tarif). */
  descriptif?: boolean;
}

/** Lecture tolérante du champ JSON `composition` (null, ancien format ou donnée invalide → liste vide). */
export function lireComposition(json: unknown): PieceComprise[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((p) =>
    p && typeof p === "object" && typeof p.pieceId === "string" && Number.isInteger(p.quantite) && p.quantite > 0
      ? [{ pieceId: p.pieceId, reference: String(p.reference ?? ""), nom: String(p.nom ?? ""), quantite: p.quantite as number, ...(p.descriptif === true ? { descriptif: true } : {}) }]
      : [],
  );
}

/** Mention imprimée sous la ligne du forfait : désignation précise des pièces fournies. */
export function libelleComposition(pieces: PieceComprise[], quantiteLigne = 1): string | undefined {
  if (pieces.length === 0) return undefined;
  return `Pièces comprises : ${pieces.map((p) => `${p.nom} (réf. ${p.reference}) × ${p.quantite * quantiteLigne}`).join(", ")}`;
}

/** Désignation sans la référence entre parenthèses (« Plaquettes (PLQ-1) » → « Plaquettes ») : elle a sa colonne. */
export function sansReference(designation: string, reference: string): string {
  const suffixe = ` (${reference})`;
  return designation.toUpperCase().endsWith(suffixe.toUpperCase()) ? designation.slice(0, -suffixe.length).trim() || designation : designation;
}

export interface PieceAMonter {
  reference: string | null;
  nom: string;
  quantite: number;
}

/**
 * Pièces de chaque prestation d'un devis, pour l'atelier. Une prestation = ligne « Forfait » ou « Main d'œuvre » (les
 * tâches de l'OR, dans le même ordre). Ses pièces : celles comprises dans la ligne (forfait, pièces rattachées), puis
 * les lignes « Pièce » placées juste en dessous dans le devis, jusqu'à la prestation suivante. Les pièces placées avant
 * toute prestation sont renvoyées à part (`seules`).
 */
export function piecesParPrestation(
  lignes: { type: string; designation: string; quantite: number; composition?: unknown; reference?: string | null }[],
): { seules: PieceAMonter[]; prestations: { designation: string; pieces: PieceAMonter[] }[] } {
  const seules: PieceAMonter[] = [];
  const prestations: { designation: string; pieces: PieceAMonter[] }[] = [];
  for (const l of lignes) {
    if (l.type === "FORFAIT" || l.type === "MAIN_OEUVRE") {
      prestations.push({ designation: l.designation, pieces: lireComposition(l.composition).map((p) => ({ reference: p.reference, nom: p.nom, quantite: p.quantite * l.quantite })) });
    } else if (l.type === "PIECE") {
      const p = { reference: l.reference ?? null, nom: l.reference ? sansReference(l.designation, l.reference) : l.designation, quantite: l.quantite };
      (prestations.at(-1)?.pieces ?? seules).push(p);
    }
  }
  return { seules, prestations };
}
