import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { objectifsSchema } from "@/lib/validators/parametres";
import { garageCourant } from "@/lib/tenant";

/** Paramètres › Objectifs (administrateur) : chiffre d'affaires HT visé par semaine et par mois. */
export const PUT = route({ permission: ["update", "parametre"], body: objectifsSchema }, async ({ body }) => {
  await db.parametreGarage.update({ where: { tenantId: await garageCourant() }, data: { objectifSemaineHT: body.objectifSemaineHT, objectifMoisHT: body.objectifMoisHT } });
  return { ok: true };
});
