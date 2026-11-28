import { z } from "zod";
import { routeSuperAdmin } from "@/lib/api-super-admin";
import { modifierGarage, supprimerGarage } from "@/lib/services/garages";
import { garageAdminSchema } from "@/lib/validators/garages";

/** Suspendre / réactiver, abonnement et fin d'essai. */
export const PATCH = routeSuperAdmin({ body: garageAdminSchema }, ({ body, params }) => modifierGarage(params.id, body));

/** Suppression définitive (toutes les données du garage), confirmée par le nom exact du garage. */
export const DELETE = routeSuperAdmin({ body: z.object({ confirmationNom: z.string().max(200) }) }, ({ body, params }) => supprimerGarage(params.id, body.confirmationNom));
