import { z } from "zod";
import { idStr } from "./common";

/** Devis à traiter : un texte suffit ; client et véhicule facultatifs (comme le rendez-vous rapide). */
export const demandeDevisSchema = z.object({
  texte: z.string().trim().min(1, "Notez la demande du client").max(500),
  clientId: idStr.nullable().optional(),
  vehiculeId: idStr.nullable().optional(),
});
export type DemandeDevisInput = z.infer<typeof demandeDevisSchema>;
