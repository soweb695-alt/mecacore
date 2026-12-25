import { idParam, route } from "@/lib/api";
import { creerAvoir } from "@/lib/services/avoirs";
import { avoirSchema, type AvoirInput } from "@/lib/validators/avoir";

/** Créer un avoir sur une facture émise (lignes et quantités choisies). */
export const POST = route<AvoirInput, undefined, { id: string }>({ permission: ["create", "facture"], body: avoirSchema }, async ({ body, params, user }) =>
  creerAvoir(user.id, idParam.parse(params).id, body),
);
