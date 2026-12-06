// Sections des devis et factures (module pur, utilisable côté serveur et client).
// Une ligne porte le titre de sa section ; les lignes CONSÉCUTIVES de même titre forment une section avec son total.

/** Titre de section normalisé : espaces superflus retirés, vide = hors section. */
export const titreSection = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ") || null;

/** Groupes consécutifs de lignes par section (titre null : lignes hors section). */
export function groupesSections<T extends { section?: string | null }>(lignes: T[]): { titre: string | null; lignes: T[] }[] {
  const groupes: { titre: string | null; lignes: T[] }[] = [];
  for (const l of lignes) {
    const t = titreSection(l.section);
    const dernier = groupes[groupes.length - 1];
    if (dernier && dernier.titre === t) dernier.lignes.push(l);
    else groupes.push({ titre: t, lignes: [l] });
  }
  return groupes;
}

/** Ligne de titre de section dans un écran de saisie. */
export interface TitreSection {
  key: string;
  titreSection: true;
  titre: string;
}
export const estTitreSection = (r: unknown): r is TitreSection => typeof r === "object" && r !== null && (r as TitreSection).titreSection === true;

/** Écran de saisie : lignes enregistrées → lignes avec, devant chaque section, sa ligne de titre. */
export function avecTitresSections<T extends { section?: string | null }>(lignes: T[], cle: () => string): (T | TitreSection)[] {
  return groupesSections(lignes).flatMap((g) => (g.titre ? [{ key: cle(), titreSection: true as const, titre: g.titre }, ...g.lignes] : g.lignes));
}

/**
 * Écran de saisie → lignes à enregistrer : chaque ligne reçoit le titre de la section placée au-dessus d'elle.
 * Erreur si une section n'a pas de titre ou ne contient aucune ligne.
 */
export function sectionsDesLignes<T extends object>(rangs: (T | TitreSection)[]): { lignes: (T & { section: string | null })[]; erreur?: string } {
  const lignes: (T & { section: string | null })[] = [];
  let courante: string | null = null;
  let vide: string | null = null;
  for (const r of rangs) {
    if (estTitreSection(r)) {
      if (vide !== null) return { lignes, erreur: `La section « ${vide} » ne contient aucune ligne.` };
      courante = titreSection(r.titre);
      if (!courante) return { lignes, erreur: "Donnez un titre à chaque section." };
      vide = courante;
      continue;
    }
    vide = null;
    lignes.push({ ...(r as T), section: courante });
  }
  if (vide !== null) return { lignes, erreur: `La section « ${vide} » ne contient aucune ligne.` };
  return { lignes };
}

/** Déplace l'élément `de` à la place de l'élément `vers` (glisser-déposer, flèches). */
export function deplacer<T extends { key: string }>(rangs: T[], de: string, vers: string): T[] {
  const i = rangs.findIndex((r) => r.key === de);
  const j = rangs.findIndex((r) => r.key === vers);
  if (i < 0 || j < 0 || i === j) return rangs;
  const copie = [...rangs];
  const [el] = copie.splice(i, 1);
  copie.splice(j, 0, el);
  return copie;
}
