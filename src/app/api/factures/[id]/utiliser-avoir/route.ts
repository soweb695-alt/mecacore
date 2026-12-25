import { z } from "zod";
import { idParam, route } from "@/lib/api";
import { utiliserAvoir } from "@/lib/services/avoirs";
import { utiliserAvoirSchema } from "@/lib/validators/avoir";

/** « Utiliser l'avoir » : paiement « Avoir » sur la facture (au plus le reste à payer). */
export const POST = route<z.infer<typeof utiliserAvoirSchema>, undefined, { id: string }>({ permission: ["create", "paiement"], body: utiliserAvoirSchema }, async ({ body, params }) =>
  utiliserAvoir(idParam.parse(params).id, body.avoirId),
);
