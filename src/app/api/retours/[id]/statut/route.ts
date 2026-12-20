import { z } from "zod";
import { idParam, route } from "@/lib/api";
import { changerStatutRetour } from "@/lib/services/retours";
import { STATUTS_RETOUR } from "@/lib/validators/retour";

const corps = z.object({ statut: z.enum(STATUTS_RETOUR) });

/** Changement de statut depuis la liste (menu déroulant), enregistré immédiatement. */
export const PATCH = route<z.infer<typeof corps>, undefined, { id: string }>({ permission: ["update", "retour"], body: corps }, async ({ body, params }) =>
  changerStatutRetour(idParam.parse(params).id, body.statut),
);
