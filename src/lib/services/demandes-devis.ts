import "server-only";
import { db, type Tx } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { estProprietaire } from "@/lib/services/proprietaires";
import type { DemandeDevisInput } from "@/lib/validators/demande-devis";

async function verifier(tx: Tx, input: DemandeDevisInput) {
  if (input.clientId && !(await tx.client.findFirst({ where: { id: input.clientId, isActive: true, anonymiseLe: null }, select: { id: true } }))) {
    throw new ApiError(400, "Client introuvable", "CLIENT_INVALIDE");
  }
  if (input.vehiculeId) {
    if (!input.clientId) throw new ApiError(400, "Choisissez d'abord le client du véhicule", "VEHICULE_INVALIDE");
    if (!(await estProprietaire(tx, input.vehiculeId, input.clientId))) throw new ApiError(400, "Ce véhicule n'appartient pas à ce client", "VEHICULE_INVALIDE");
  }
}

/** Note un devis à traiter (demande du client) : le devis sera fait plus tard depuis l'onglet « À traiter ». */
export async function creerDemandeDevis(userId: string, input: DemandeDevisInput) {
  return db.$transaction(async (tx) => {
    await verifier(tx, input);
    const d = await tx.demandeDevis.create({ data: { texte: input.texte, clientId: input.clientId ?? null, vehiculeId: input.vehiculeId ?? null, userId }, select: { id: true } });
    return { id: d.id };
  });
}

export async function modifierDemandeDevis(id: string, input: DemandeDevisInput) {
  return db.$transaction(async (tx) => {
    const d = await tx.demandeDevis.findUnique({ where: { id }, select: { devisId: true } });
    if (!d) throw new ApiError(404, "Devis à traiter introuvable", "INTROUVABLE");
    if (d.devisId) throw new ApiError(409, "Le devis a déjà été fait pour cette demande", "DEJA_TRAITEE");
    await verifier(tx, input);
    await tx.demandeDevis.update({ where: { id }, data: { texte: input.texte, clientId: input.clientId ?? null, vehiculeId: input.vehiculeId ?? null } });
    return { id };
  });
}

export async function supprimerDemandeDevis(id: string) {
  const r = await db.demandeDevis.deleteMany({ where: { id, devisId: null } });
  if (r.count === 0) throw new ApiError(404, "Devis à traiter introuvable", "INTROUVABLE");
  return { id };
}

/** Rattache le devis fait depuis la demande : elle quitte « À traiter » (dans la transaction de création du devis). */
export async function rattacherDevis(tx: Tx, demandeId: string, devisId: string) {
  await tx.demandeDevis.updateMany({ where: { id: demandeId, devisId: null }, data: { devisId } });
}

/** Devis à traiter (pas encore faits), les plus anciens d'abord. */
export function listerDemandesATraiter(take = 100) {
  return db.demandeDevis.findMany({
    where: { devisId: null },
    orderBy: { createdAt: "asc" },
    take,
    select: {
      id: true,
      texte: true,
      createdAt: true,
      client: { select: { id: true, type: true, firstName: true, lastName: true, companyName: true, phone: true } },
      vehicule: { select: { id: true, marque: true, modele: true, immatriculation: true } },
      user: { select: { firstName: true } },
    },
  });
}
