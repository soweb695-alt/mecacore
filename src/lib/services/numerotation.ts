import "server-only";
import type { Tx } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { anneeParis, formatNumero } from "@/lib/numbering";
import { garageCourant } from "@/lib/tenant";

/** Prochain numéro de facture de l'année en cours (dernier attribué + 1). */
export async function prochainNumeroFactureActuel(tx: Pick<Tx, "compteur">, date = new Date()): Promise<number> {
  const c = await tx.compteur.findUnique({ where: { tenantId_type_annee: { tenantId: await garageCourant(), type: "FACTURE", annee: anneeParis(date) } } });
  return (c?.valeur ?? 0) + 1;
}

/**
 * Reprise de la numérotation (Paramètres › Facturation) : le compteur de l'année peut seulement avancer, jamais
 * reculer (pas de doublon ni de numéro réutilisé). Un numéro déjà porté par une facture (ex. importée) est refusé.
 */
export async function reglerProchainNumeroFacture(tx: Tx, prochain: number, prefixe: string, date = new Date()) {
  const annee = anneeParis(date);
  const tenantId = await garageCourant();
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`compteur-FACTURE-${tenantId}`}))`;
  const actuel = await prochainNumeroFactureActuel(tx, date);
  if (prochain === actuel) return;
  if (prochain < actuel) {
    throw new ApiError(400, `Le prochain numéro ne peut pas revenir en arrière : la facture ${formatNumero(prefixe, annee, actuel - 1)} existe déjà. Minimum : ${actuel}.`, "NUMERO_INVALIDE");
  }
  const numero = formatNumero(prefixe, annee, prochain);
  if (await tx.facture.count({ where: { numero } })) throw new ApiError(409, `Le numéro ${numero} est déjà utilisé par une facture.`, "NUMERO_INVALIDE");
  await tx.compteur.upsert({ where: { tenantId_type_annee: { tenantId, type: "FACTURE", annee } }, create: { tenantId, type: "FACTURE", annee, valeur: prochain - 1 }, update: { valeur: prochain - 1 } });
}
