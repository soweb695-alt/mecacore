import { z } from "zod";
import { idParam, route } from "@/lib/api";
import { recevoirLigne } from "@/lib/services/bl";

const params = idParam.extend({ ligneId: z.string().min(1).max(64) });

/** « Pièce reçue » : le reste de la pièce entre en stock, elle quitte « Pièces à commander ». */
export const POST = route<undefined, undefined, { id: string; ligneId: string }>({ permission: ["update", "bonCommande"] }, async ({ params: p }) => {
  const { id, ligneId } = params.parse(p);
  return recevoirLigne(id, ligneId);
});
