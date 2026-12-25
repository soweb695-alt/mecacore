import "server-only";
import type { Tx } from "@/lib/db";
import { garageCourant } from "@/lib/tenant";

export type TypeCompteur = "DEVIS" | "FACTURE" | "ORDRE" | "BC" | "BL" | "RET" | "AVOIR";

/** Préfixes fixes : avoirs « AV » (suite à part des factures). */
const PREFIXES_FIXES: Partial<Record<TypeCompteur, string>> = { AVOIR: "AV" };

/** Préfixes paramétrables (onglet Paramètres). Les retours & consignées utilisent le préfixe fixe « RET ». */
const PREFIXES: Partial<Record<TypeCompteur, "prefixDevis" | "prefixFacture" | "prefixOrdre" | "prefixBonCommande" | "prefixBonLivraison">> = {
  DEVIS: "prefixDevis",
  FACTURE: "prefixFacture",
  ORDRE: "prefixOrdre",
  BC: "prefixBonCommande",
  BL: "prefixBonLivraison",
};

/** Année civile à Paris (les compteurs repartent à 1 le 1er janvier). */
export const anneeParis = (date = new Date()) => Number(new Intl.DateTimeFormat("fr-FR", { year: "numeric", timeZone: "Europe/Paris" }).format(date));

/** Format des numéros : {PREFIXE}-{ANNEE}-{COMPTEUR sur 4 chiffres}. */
export const formatNumero = (prefixe: string, annee: number, n: number) => `${prefixe}-${annee}-${String(n).padStart(4, "0")}`;

/** Numéro séquentiel {PREFIXE}-{ANNEE}-{COMPTEUR_4}, incrémenté atomiquement dans la transaction. */
export async function prochainNumero(tx: Tx, type: TypeCompteur, date = new Date()): Promise<string> {
  const annee = anneeParis(date);
  const champ = PREFIXES[type];
  const tenantId = await garageCourant();
  const params = champ ? await tx.parametreGarage.findUnique({ where: { tenantId } }) : null;
  const prefixe = (champ && params?.[champ]) || PREFIXES_FIXES[type] || type;
  // Upsert + increment : verrouillage de ligne géré par PostgreSQL.
  const compteur = await tx.compteur.upsert({
    where: { tenantId_type_annee: { tenantId, type, annee } },
    // tenantId explicite : Prisma peut alors faire un INSERT … ON CONFLICT atomique (compteurs concurrents).
    create: { tenantId, type, annee, valeur: 1 },
    update: { valeur: { increment: 1 } },
  });
  return formatNumero(prefixe, annee, compteur.valeur);
}
