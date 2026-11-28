import type { Role } from "@/lib/permissions";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    role: Role;
    /** Garage (tenant) de l'utilisateur ; absent pour le Super Admin. */
    tenantId?: string;
    /** Compte Super Admin de la plateforme (rattaché à aucun garage). */
    superAdmin?: boolean;
  }
  interface Session {
    user: { id: string; role: Role; name?: string | null; email?: string | null; superAdmin?: boolean };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    tenantId?: string;
    superAdmin?: boolean;
  }
}
