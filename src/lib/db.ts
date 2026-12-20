import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@/generated/prisma/client";
import { contexteCourant, executerDansContexte, type ContexteGarage } from "@/lib/tenant";

/**
 * Cloisonnement des garages (multi-tenant), en deux protections :
 *
 * 1. PostgreSQL (Row-Level Security, voir la migration « multi_garages ») : chaque table ne laisse lire et écrire que
 *    les lignes dont `tenantId` = `app.tenant_id`. Ce réglage est posé DANS CHAQUE TRANSACTION (set_config local),
 *    compatible avec le pooler Neon (PgBouncer en mode transaction) :
 *      - une requête isolée part dans une transaction courte [réglage, requête] ;
 *      - une transaction de l'application (`db.$transaction(async (tx) => …)`) commence par le réglage.
 *    Les nouvelles lignes reçoivent ce garage par défaut (valeur par défaut de la colonne `tenantId`).
 * 2. Le client ajoute aussi `tenantId` aux filtres de lecture, modification et suppression.
 */

/** Tables sans garage : la plateforme elle-même. */
const MODELES_PLATEFORME = new Set(["Garage", "SuperAdmin", "InvitationGarage", "TentativeConnexion"]);
const AVEC_FILTRE = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy", "update", "updateMany", "updateManyAndReturn", "delete", "deleteMany"]);
// « upsert » n'est pas filtré ici : Prisma ne pourrait plus utiliser INSERT … ON CONFLICT (atomique, compteurs
// concurrents). La Row-Level Security le cloisonne de toute façon.

type Base = ReturnType<typeof creerBase>;

function creerBase() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL est manquante");
  const adapter = new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 10_000 });
  // Le logo (jusqu'à 1 Mo) n'est lu que lorsqu'on le demande explicitement (`select: { logoData: true }`).
  return new PrismaClient({
    adapter,
    omit: { parametreGarage: { logoData: true, gmailMotDePasse: true }, ficheControle: { examinantSignature: true, responsableSignature: true }, photoOR: { data: true }, ordreReparation: { signatureData: true } },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/** Réglage du garage pour la transaction en cours (local : effacé à la fin de la transaction). */
const reglage = (client: Pick<Base, "$executeRaw">, c: ContexteGarage) =>
  client.$executeRaw`SELECT set_config('app.tenant_id', ${c.tenantId ?? ""}, true), set_config('app.bypass', ${c.bypass ? "on" : "off"}, true)`;

function creerClient() {
  const base = creerBase();
  const etendu = base.$extends({
    name: "cloisonnement-garage",
    query: {
      async $allOperations({ model, operation, args, query, ...rest }) {
        const c = await contexteCourant();
        // Filtre applicatif (2e protection) : lectures, modifications, suppressions des tables des garages.
        // Sans garage identifié (et hors traitement de plateforme) : filtre impossible, aucune ligne (sécurité par défaut,
        // même si le rôle de connexion contournait la Row-Level Security).
        if (model && !MODELES_PLATEFORME.has(model) && AVEC_FILTRE.has(operation) && !c.bypass) {
          const tenantId = c.tenantId ?? "";
          const a = (args ?? {}) as { where?: Record<string, unknown> };
          const unique = operation.startsWith("findUnique") || operation === "update" || operation === "delete";
          a.where = unique ? { ...a.where, tenantId } : { AND: [a.where ?? {}, { tenantId }] };
          args = a as typeof args;
        }
        // Déjà dans une transaction : le réglage du garage y a été posé au début.
        if (((rest as { __internalParams?: { transaction?: unknown } }).__internalParams)?.transaction) return query(args);
        const [, resultat] = await base.$transaction([reglage(base, c), query(args) as Prisma.PrismaPromise<unknown>]);
        return resultat;
      },
    },
  });

  type Etendu = typeof etendu;
  /** Transactions de l'application : réglage du garage en première instruction, contexte conservé dans le rappel. */
  const transaction = async (arg: unknown, options?: unknown) => {
    const c = await contexteCourant();
    if (typeof arg === "function") {
      const fn = arg as (tx: unknown) => Promise<unknown>;
      return etendu.$transaction(async (tx) => {
        await reglage(tx as unknown as Pick<Base, "$executeRaw">, c);
        return executerDansContexte(c, () => fn(tx));
      }, options as never);
    }
    const lot = arg as Prisma.PrismaPromise<unknown>[];
    const r = await etendu.$transaction([reglage(base, c), ...lot], options as never);
    return r.slice(1);
  };

  return new Proxy(etendu, {
    get(cible, prop, recepteur) {
      if (prop === "$transaction") return transaction;
      return Reflect.get(cible, prop, recepteur);
    },
  }) as Etendu;
}

type Client = ReturnType<typeof creerClient>;
const globalForPrisma = globalThis as unknown as { prisma?: Client };

export const db = globalForPrisma.prisma ?? creerClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
