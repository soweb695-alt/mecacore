import { idParam, route } from "@/lib/api";
import { modifierDevis, supprimerDevisBrouillon } from "@/lib/services/devis";
import { devisSchema } from "@/lib/validators/devis";

export const PATCH = route<ReturnType<typeof devisSchema.parse>, undefined, { id: string }>(
  { permission: ["update", "devis"], body: devisSchema },
  async ({ body, params }) => modifierDevis(idParam.parse(params).id, body),
);

/** Supprimer un brouillon (jamais envoyé ni validé). */
export const DELETE = route<undefined, undefined, { id: string }>({ permission: ["update", "devis"] }, async ({ params }) => supprimerDevisBrouillon(idParam.parse(params).id));
