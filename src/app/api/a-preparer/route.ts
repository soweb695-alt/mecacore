import { z } from "zod";
import { route } from "@/lib/api";
import { marquerImprime } from "@/lib/services/a-preparer";

const schema = z.object({ type: z.enum(["OR", "BL"]), id: z.string().min(1).max(40) });

/** « Pièces à préparer » : l'OR ou le BL vient d'être imprimé (la ligne disparaît 2 jours après). */
export const POST = route<z.infer<typeof schema>>({ permission: ["read", "bonLivraison"], body: schema }, async ({ body }) => marquerImprime(body.type, body.id));
