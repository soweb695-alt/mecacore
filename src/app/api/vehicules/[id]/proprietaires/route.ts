import { z } from "zod";
import { idParam, route } from "@/lib/api";
import { ajouterProprietaire, changerProprietaire, retirerProprietaire } from "@/lib/services/proprietaires";
import { idStr } from "@/lib/validators/common";

const unClient = z.object({ clientId: idStr });
const changement = z.object({ clientIds: z.array(idStr).min(1, "Choisissez au moins un nouveau propriétaire").max(10) });

/** Ajoute un propriétaire actuel (co-propriétaire). */
export const POST = route<z.infer<typeof unClient>, undefined, { id: string }>({ permission: ["update", "vehicule"], body: unClient }, async ({ body, params }) =>
  ajouterProprietaire(idParam.parse(params).id, body.clientId),
);

/** Véhicule vendu : les propriétaires actuels passent dans l'historique, ceux-ci deviennent propriétaires. */
export const PUT = route<z.infer<typeof changement>, undefined, { id: string }>({ permission: ["update", "vehicule"], body: changement }, async ({ body, params }) =>
  changerProprietaire(idParam.parse(params).id, body.clientIds),
);

/** Retire un propriétaire actuel (il passe dans l'historique). */
export const DELETE = route<z.infer<typeof unClient>, undefined, { id: string }>({ permission: ["update", "vehicule"], body: unClient }, async ({ body, params }) =>
  retirerProprietaire(idParam.parse(params).id, body.clientId),
);
