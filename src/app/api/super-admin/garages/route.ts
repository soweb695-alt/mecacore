import { routeSuperAdmin } from "@/lib/api-super-admin";
import { creerGarage, listerGarages } from "@/lib/services/garages";
import { inscriptionSchema } from "@/lib/validators/garages";

export const GET = routeSuperAdmin({}, () => listerGarages());

/** Création d'un garage et de son administrateur par le Super Admin. */
export const POST = routeSuperAdmin({ body: inscriptionSchema }, ({ body }) => creerGarage(body, { inscriptionPublique: false }));
