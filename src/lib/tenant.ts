import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { decode } from "next-auth/jwt";
import { NOM_COOKIE_SESSION } from "@/lib/session-cookie";

/**
 * Contexte « garage » (tenant) de chaque requête à la base de données.
 *
 * - Dans une requête web authentifiée, le garage est lu dans le cookie de session signé (JWT) : toutes les requêtes
 *   SQL de la page ou de l'API sont automatiquement limitées à ce garage.
 * - Les traitements sans session (connexion, inscription, Super Admin, tâches planifiées, scripts) déclarent leur
 *   contexte explicitement : `avecGarage(id, …)` ou `sansCloisonnement(…)`.
 * - Sans contexte : aucune ligne n'est lisible ni modifiable (PostgreSQL refuse, voir la Row-Level Security).
 *
 * Le contexte est transmis à PostgreSQL dans chaque transaction (`app.tenant_id`, `app.bypass`) : voir `db.ts`.
 */
export interface ContexteGarage {
  tenantId: string | null;
  /** Accès à tous les garages : réservé aux traitements de la plateforme (jamais à une requête d'utilisateur). */
  bypass: boolean;
}

// Instance unique pour tout le processus : le client Prisma est partagé (globalThis) entre les modules, qui peuvent
// être chargés en plusieurs exemplaires (routes compilées séparément) ; chacun doit lire le même contexte.
const globalGarage = globalThis as unknown as { __contexteGarage?: AsyncLocalStorage<ContexteGarage> };
const stockage = (globalGarage.__contexteGarage ??= new AsyncLocalStorage<ContexteGarage>());

/** Rétablit un contexte déjà calculé (rappel d'une transaction, exécuté par Prisma hors du contexte d'origine). */
export function executerDansContexte<T>(c: ContexteGarage, fn: () => Promise<T>): Promise<T> {
  // « await » DANS le contexte : les requêtes Prisma ne partent qu'au moment où elles sont attendues.
  return stockage.run(c, async () => await fn());
}

/** Exécute `fn` dans le contexte d'un garage précis (inscription d'un garage, scripts, tests). */
export function avecGarage<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
  return executerDansContexte({ tenantId, bypass: false }, fn);
}

/**
 * Exécute `fn` sans cloisonnement (tous les garages) : connexion (recherche du compte par e-mail), inscription,
 * Super Admin, tâches planifiées. À n'utiliser que pour ces traitements de plateforme.
 */
export function sansCloisonnement<T>(fn: () => Promise<T>): Promise<T> {
  return executerDansContexte({ tenantId: null, bypass: true }, fn);
}

let garageParDefautTests: string | null = null;
/** Tests uniquement : garage utilisé quand aucun contexte n'est déclaré (les services sont appelés hors requête web). */
export function definirGarageParDefautPourTests(tenantId: string | null) {
  if (process.env.NODE_ENV !== "test") throw new Error("Réservé aux tests");
  garageParDefautTests = tenantId;
}

// Cookie de session → garage : mémorisé (le décodage du JWT chiffré coûte un peu de calcul).
const cacheSessions = new Map<string, string | null>();

async function garageDeLaSession(): Promise<string | null> {
  let jeton: string | undefined;
  try {
    const { cookies } = await import("next/headers");
    jeton = (await cookies()).get(NOM_COOKIE_SESSION)?.value;
  } catch {
    return null; // hors d'une requête web (script, tâche, test)
  }
  if (!jeton) return null;
  if (cacheSessions.has(jeton)) return cacheSessions.get(jeton)!;
  let tenantId: string | null = null;
  try {
    const t = await decode({ token: jeton, secret: process.env.NEXTAUTH_SECRET ?? "" });
    tenantId = typeof t?.tenantId === "string" ? t.tenantId : null;
  } catch {
    tenantId = null;
  }
  if (cacheSessions.size > 5000) cacheSessions.clear();
  cacheSessions.set(jeton, tenantId);
  return tenantId;
}

/** Contexte de la requête en cours : explicite, sinon celui de la session, sinon aucun (rien n'est accessible). */
export async function contexteCourant(): Promise<ContexteGarage> {
  const explicite = stockage.getStore();
  if (explicite) return explicite;
  const deSession = await garageDeLaSession();
  if (deSession) return { tenantId: deSession, bypass: false };
  if (garageParDefautTests && process.env.NODE_ENV === "test") return { tenantId: garageParDefautTests, bypass: false };
  return { tenantId: null, bypass: false };
}

/** Garage de la requête en cours ; erreur s'il n'y en a pas (ex. paramètres du garage, compteurs). */
export async function garageCourant(): Promise<string> {
  const c = await contexteCourant();
  if (!c.tenantId) throw new Error("Aucun garage dans le contexte de la requête");
  return c.tenantId;
}
