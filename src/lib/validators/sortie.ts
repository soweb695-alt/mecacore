import { z } from "zod";
import { idStr, optStr } from "./common";

/** Sortie de pièces pour le garage (consommables) : non facturée, un ordre de réparation peut être indiqué. */
export const sortieSchema = z.object({
  pieceId: idStr,
  quantite: z.number().int("Quantité entière requise").min(1, "Quantité invalide").max(10000, "Quantité invalide"),
  motif: optStr(200),
  ordreId: idStr.nullable().optional(),
});
export type SortieInput = z.infer<typeof sortieSchema>;

export const sortiesQuery = z.object({ page: z.coerce.number().int().min(1).default(1) });
export const recherchePieceQuery = z.object({ q: z.string().trim().max(100).default("") });
