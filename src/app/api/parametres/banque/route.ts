import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { banqueSchema } from "@/lib/validators/parametres";
import { garageCourant } from "@/lib/tenant";

/** Coordonnées bancaires du garage (administrateur) : affichées sur le PDF des factures réglées par virement. */
export const PATCH = route({ permission: ["update", "parametre"], body: banqueSchema }, async ({ body }) => {
  await db.parametreGarage.update({ where: { tenantId: await garageCourant() }, data: { iban: body.iban || null, bic: body.bic || null } });
  return { ok: true };
});
