import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, type Action, type Resource, type Role } from "@/lib/permissions";
// Import statique : une importation dynamique pourrait créer une seconde instance du contexte garage.
import { sansCloisonnement } from "@/lib/tenant";

export interface CurrentUser {
  id: string;
  /** Garage (tenant) de l'utilisateur : toutes ses données y sont limitées. */
  tenantId: string;
  role: Role;
  email: string;
  firstName: string;
  lastName: string;
}

/**
 * Utilisateur courant, relu en base à chaque requête : un compte désactivé ou un
 * changement de rôle prend effet immédiatement, sans attendre l'expiration du JWT.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id || session.user.superAdmin) return null;
  // Lecture limitée au garage de la session (cloisonnement) : un compte d'un autre garage n'est jamais trouvé.
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, tenantId: true, role: true, email: true, firstName: true, lastName: true, isActive: true, garage: { select: { statut: true } } },
  });
  // Compte désactivé ou garage suspendu par le Super Admin : accès coupé immédiatement.
  if (!user || !user.isActive || user.garage.statut !== "ACTIF") return null;
  return { id: user.id, tenantId: user.tenantId, role: user.role, email: user.email, firstName: user.firstName, lastName: user.lastName };
});

/** Pour les pages serveur : redirige vers la connexion si non authentifié. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Pour les pages serveur : redirige vers l'accueil si le rôle n'a pas le droit. */
export async function requirePage(action: Action, resource: Resource): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user, action, resource)) redirect(user.role === "MECANICIEN" ? "/rendez-vous" : "/dashboard");
  return user;
}

/** Super Admin connecté (compte de plateforme, relu en base à chaque requête) ; null sinon. */
export const getSuperAdmin = cache(async (): Promise<{ id: string; email: string } | null> => {
  const session = await getServerSession(authOptions);
  if (!session?.user?.superAdmin || !session.user.id) return null;
  return sansCloisonnement(() => db.superAdmin.findUnique({ where: { id: session.user.id }, select: { id: true, email: true } }));
});

/** Pages du Super Admin : connexion dédiée sinon. */
export async function requireSuperAdmin() {
  const sa = await getSuperAdmin();
  if (!sa) redirect("/super-admin/login");
  return sa;
}
