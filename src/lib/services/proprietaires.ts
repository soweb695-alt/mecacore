import "server-only";
import { db, type Tx } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { nomClient } from "@/lib/format";

/**
 * Propriétaires d'un véhicule : plusieurs propriétaires actuels possibles, et l'historique des anciens
 * (`jusquAu`). `Vehicule.clientId` reste le propriétaire principal : le premier des propriétaires actuels.
 */
type Client = Pick<Tx, "proprietaireVehicule" | "vehicule">;

/**
 * Le client est-il un propriétaire actuel du véhicule ? Le propriétaire principal (`Vehicule.clientId`) l'est
 * toujours, même sans ligne d'historique (véhicule créé directement en base : import, données de départ).
 */
export async function estProprietaire(tx: Client, vehiculeId: string, clientId: string) {
  if ((await tx.proprietaireVehicule.count({ where: { vehiculeId, clientId, jusquAu: null } })) > 0) return true;
  return (await tx.vehicule.count({ where: { id: vehiculeId, clientId } })) > 0;
}

/** Nombre de propriétaires actuels (0 : véhicule sans propriétaire). */
export async function nbProprietaires(tx: Client, vehiculeId: string) {
  const n = await tx.proprietaireVehicule.count({ where: { vehiculeId, jusquAu: null } });
  return n > 0 ? n : await tx.vehicule.count({ where: { id: vehiculeId, clientId: { not: null } } });
}

/** Propriétaire principal = le plus ancien des propriétaires actuels (null s'il n'y en a plus). */
async function majPrincipal(tx: Client, vehiculeId: string) {
  const p = await tx.proprietaireVehicule.findFirst({ where: { vehiculeId, jusquAu: null }, orderBy: { depuis: "asc" }, select: { clientId: true } });
  await tx.vehicule.update({ where: { id: vehiculeId }, data: { clientId: p?.clientId ?? null } });
}

/** Propriétaire principal sans ligne d'historique (créé directement en base) : sa ligne est ajoutée. */
async function completerHistorique(tx: Client, vehiculeId: string) {
  const v = await tx.vehicule.findUnique({ where: { id: vehiculeId }, select: { clientId: true, createdAt: true } });
  if (v?.clientId && (await tx.proprietaireVehicule.count({ where: { vehiculeId, clientId: v.clientId } })) === 0) {
    await tx.proprietaireVehicule.create({ data: { vehiculeId, clientId: v.clientId, depuis: v.createdAt } });
  }
}

/** Ajoute un propriétaire actuel (sans effet s'il l'est déjà). */
export async function ajouterProprietaireTx(tx: Client, vehiculeId: string, clientId: string) {
  await completerHistorique(tx, vehiculeId);
  if ((await tx.proprietaireVehicule.count({ where: { vehiculeId, clientId, jusquAu: null } })) === 0) await tx.proprietaireVehicule.create({ data: { vehiculeId, clientId } });
  await majPrincipal(tx, vehiculeId);
}

async function verifier(tx: Tx, vehiculeId: string, clientIds: string[]) {
  const v = await tx.vehicule.findUnique({ where: { id: vehiculeId }, select: { id: true } });
  if (!v) throw new ApiError(404, "Véhicule introuvable", "INTROUVABLE");
  const clients = await tx.client.findMany({ where: { id: { in: clientIds }, isActive: true, anonymiseLe: null }, select: { id: true } });
  if (clients.length !== new Set(clientIds).size) throw new ApiError(400, "Client introuvable", "CLIENT_INTROUVABLE");
}

export async function ajouterProprietaire(vehiculeId: string, clientId: string) {
  return db.$transaction(async (tx) => {
    await verifier(tx, vehiculeId, [clientId]);
    await ajouterProprietaireTx(tx, vehiculeId, clientId);
    return { vehiculeId, clientId };
  });
}

/** Retire un propriétaire actuel : il passe dans l'historique (anciens propriétaires). */
export async function retirerProprietaire(vehiculeId: string, clientId: string) {
  return db.$transaction(async (tx) => {
    await completerHistorique(tx, vehiculeId);
    const r = await tx.proprietaireVehicule.updateMany({ where: { vehiculeId, clientId, jusquAu: null }, data: { jusquAu: new Date() } });
    if (r.count === 0) throw new ApiError(404, "Ce client n'est pas propriétaire de ce véhicule", "INTROUVABLE");
    await majPrincipal(tx, vehiculeId);
    return { vehiculeId, clientId };
  });
}

/** Véhicule vendu : tous les propriétaires actuels passent dans l'historique, les nouveaux deviennent propriétaires. */
export async function changerProprietaire(vehiculeId: string, clientIds: string[]) {
  return db.$transaction(async (tx) => {
    await verifier(tx, vehiculeId, clientIds);
    await completerHistorique(tx, vehiculeId);
    const now = new Date();
    await tx.proprietaireVehicule.updateMany({ where: { vehiculeId, jusquAu: null, clientId: { notIn: clientIds } }, data: { jusquAu: now } });
    for (const c of clientIds) await ajouterProprietaireTx(tx, vehiculeId, c);
    await majPrincipal(tx, vehiculeId);
    return { vehiculeId };
  });
}

/** Fiche véhicule : propriétaires actuels puis anciens. */
export async function listerProprietaires(vehiculeId: string) {
  await db.$transaction((tx) => completerHistorique(tx, vehiculeId));
  const l = await db.proprietaireVehicule.findMany({
    where: { vehiculeId },
    orderBy: [{ jusquAu: { sort: "desc", nulls: "first" } }, { depuis: "asc" }],
    include: { client: { select: { id: true, type: true, firstName: true, lastName: true, companyName: true, phone: true } } },
  });
  return l.map((p) => ({ clientId: p.clientId, nom: nomClient(p.client), telephone: p.client.phone, depuis: p.depuis, jusquAu: p.jusquAu }));
}
