import { routeSuperAdmin } from "@/lib/api-super-admin";
import { rechercherAdresses } from "@/lib/integrations/adresse";

/** Suggestions d'adresses (création d'un garage par le Super Admin). */
export const GET = routeSuperAdmin({}, ({ req }) => rechercherAdresses((req.nextUrl.searchParams.get("q") ?? "").slice(0, 200)));
