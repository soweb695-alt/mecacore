import { z } from "zod";
import { idParam, route } from "@/lib/api";
import { commanderLigne } from "@/lib/services/bl";
import { commandeLigneSchema } from "@/lib/validators/bl";

const params = idParam.extend({ ligneId: z.string().min(1).max(64) });

/** Menu « Commander » : la pièce passe « Commandée » avec sa livraison prévue. */
export const POST = route<z.infer<typeof commandeLigneSchema>, undefined, { id: string; ligneId: string }>(
  { permission: ["update", "bonCommande"], body: commandeLigneSchema },
  async ({ body, params: p }) => {
    const { id, ligneId } = params.parse(p);
    return commanderLigne(id, ligneId, body.livraison);
  },
);
