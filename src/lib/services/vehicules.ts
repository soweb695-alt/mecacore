import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { nn } from "@/lib/validators/common";
import type { VehiculeInput } from "@/lib/validators/vehicule";

export function vehiculeData(b: VehiculeInput): Prisma.VehiculeUncheckedCreateInput {
  return {
    clientId: b.clientId ?? null,
    vin: nn(b.vin),
    immatriculation: b.immatriculation.replace(/\s/g, "-"),
    marque: b.marque,
    modele: b.modele,
    annee: b.annee,
    motorisation: nn(b.motorisation),
    kilometrage: b.kilometrage ?? null,
    prochainCT: b.prochainCT ? new Date(`${b.prochainCT}T12:00:00Z`) : null,
  };
}

/** Plaque saisie sans tirets ni espaces (« ab123cd ») : comparaison sur la plaque normalisée, requête paramétrée. */
export async function idsVehiculesParPlaque(q: string): Promise<string[]> {
  const compact = q.replace(/[\s-]/g, "").replace(/[%_\\]/g, "");
  if (compact.length < 2) return [];
  const r = await db.$queryRaw<{ id: string }[]>`SELECT id FROM "Vehicule" WHERE REPLACE(REPLACE(immatriculation, '-', ''), ' ', '') ILIKE ${`%${compact}%`} LIMIT 50`;
  return r.map((x) => x.id);
}

const SELECT_CLIENT = { id: true, type: true, firstName: true, lastName: true, companyName: true, discountRate: true } as const;

/**
 * Recherche par plaque, VIN, marque, modèle ou nom d'un propriétaire actuel. Un véhicule à plusieurs propriétaires
 * donne une ligne par propriétaire (le devis ou le rendez-vous demande ainsi lequel choisir). Avec `clientId` : les
 * véhicules dont ce client est propriétaire actuel.
 */
export interface VehiculeTrouve {
  id: string;
  immatriculation: string;
  marque: string;
  modele: string;
  annee: number | null;
  motorisation: string | null;
  vin: string | null;
  kilometrage: number | null;
  prochainCT: string | null;
  /** Propriétaire de cette ligne (un véhicule à plusieurs propriétaires a une ligne par propriétaire). */
  clientId: string | null;
  client: { id: string; type: "PARTICULIER" | "PRO"; firstName: string | null; lastName: string | null; companyName: string | null; discountRate: number } | null;
  nbProprietaires: number;
}

export async function rechercherVehicules(opts: { q?: string; clientId?: string; take?: number }): Promise<VehiculeTrouve[]> {
  const q = opts.q?.trim();
  const parPlaque = q ? await idsVehiculesParPlaque(q) : [];
  const nom = (champ: string) => ({ [champ]: { contains: q, mode: "insensitive" as const } });
  const proprietaireNomme = q ? { OR: [nom("lastName"), nom("firstName"), nom("companyName")] } : undefined;
  const where: Prisma.VehiculeWhereInput = {
    ...(opts.clientId ? { OR: [{ clientId: opts.clientId }, { proprietaires: { some: { clientId: opts.clientId, jusquAu: null } } }] } : {}),
    ...(q
      ? {
          AND: [
            {
              OR: [
                { immatriculation: { contains: q, mode: "insensitive" } },
                { id: { in: parPlaque } },
                { vin: { contains: q, mode: "insensitive" } },
                { marque: { contains: q, mode: "insensitive" } },
                { modele: { contains: q, mode: "insensitive" } },
                { client: proprietaireNomme },
                { proprietaires: { some: { jusquAu: null, client: proprietaireNomme } } },
              ],
            },
          ],
        }
      : {}),
  };
  const items = await db.vehicule.findMany({
    where,
    orderBy: { immatriculation: "asc" },
    take: opts.take ?? 50,
    include: { client: { select: SELECT_CLIENT }, proprietaires: { where: { jusquAu: null }, orderBy: { depuis: "asc" }, select: { client: { select: SELECT_CLIENT } } } },
  });
  return items.flatMap((v): VehiculeTrouve[] => {
    const base = {
      id: v.id,
      immatriculation: v.immatriculation,
      marque: v.marque,
      modele: v.modele,
      annee: v.annee,
      motorisation: v.motorisation,
      vin: v.vin,
      kilometrage: v.kilometrage,
      prochainCT: v.prochainCT ? v.prochainCT.toISOString().slice(0, 10) : null,
    };
    // Propriétaires actuels (le principal d'abord, même sans ligne d'historique).
    const proprietaires = [...(v.client ? [v.client] : []), ...v.proprietaires.map((p) => p.client)].filter((c, i, l) => l.findIndex((x) => x.id === c.id) === i);
    const retenus = opts.clientId ? proprietaires.filter((c) => c.id === opts.clientId) : proprietaires;
    if (retenus.length === 0) return [{ ...base, clientId: null, client: null, nbProprietaires: 0 }];
    return retenus.map((c) => ({ ...base, clientId: c.id, client: { ...c, discountRate: Number(c.discountRate) }, nbProprietaires: proprietaires.length }));
  });
}
