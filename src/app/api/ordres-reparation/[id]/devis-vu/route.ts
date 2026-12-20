import { ApiError, idParam, route } from "@/lib/api";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";

/** L'atelier a pris connaissance de la modification du devis : le badge « Devis modifié » disparaît. */
export const POST = route<undefined, undefined, { id: string }>({ permission: ["update", "ordre"] }, async ({ params, user }) => {
  const { id } = idParam.parse(params);
  const o = await db.ordreReparation.findUnique({ where: { id }, select: { userId: true } });
  if (!o || !can(user, "update", "ordre", o.userId)) throw new ApiError(404, "Ordre de réparation introuvable", "INTROUVABLE");
  await db.ordreReparation.update({ where: { id }, data: { devisModifieLe: null } });
  return { id };
});
