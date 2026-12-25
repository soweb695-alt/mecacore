import { z } from "zod";
import { idStr } from "./common";

/** Avoir : lignes de la facture et quantités reprises, remise en stock confirmée, remboursement ou déduction. */
export const avoirSchema = z.object({
  lignes: z
    .array(z.object({ ligneFactureId: idStr, quantite: z.number().positive("Quantité invalide").max(10000), remiseEnStock: z.boolean().optional() }))
    .min(1, "Cochez au moins une ligne")
    .max(60),
  remboursement: z.enum(["REMBOURSE", "A_DEDUIRE"]),
});
export type AvoirInput = z.infer<typeof avoirSchema>;

export const utiliserAvoirSchema = z.object({ avoirId: idStr });
