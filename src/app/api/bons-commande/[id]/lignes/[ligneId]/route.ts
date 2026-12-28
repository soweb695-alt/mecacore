import { z } from "zod";
import { idParam, route } from "@/lib/api";
import { supprimerLigneCommande } from "@/lib/services/bl";

const params = idParam.extend({ ligneId: z.string().min(1).max(64) });

/** Retirer une pièce pas encore commandée ni reçue. */
export const DELETE = route<undefined, undefined, { id: string; ligneId: string }>({ permission: ["update", "bonCommande"] }, async ({ params: p }) => {
  const { id, ligneId } = params.parse(p);
  return supprimerLigneCommande(id, ligneId);
});
