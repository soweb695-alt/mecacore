import { z } from "zod";
import { route } from "@/lib/api";
import { marquerPreparation } from "@/lib/services/a-preparer";

const schema = z.object({ type: z.enum(["OR", "BL"]), id: z.string().min(1).max(40), action: z.enum(["imprime", "en-cours", "prepare"]).default("imprime") });

/** « Pièces à préparer » : imprimé, en cours de préparation ou préparé (la ligne quitte alors la liste). */
export const POST = route<z.infer<typeof schema>>({ permission: ["read", "bonLivraison"], body: schema }, async ({ body }) => marquerPreparation(body.type, body.id, body.action));
