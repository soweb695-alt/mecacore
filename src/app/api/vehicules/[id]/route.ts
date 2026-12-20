import { db } from "@/lib/db";
import { idParam, route } from "@/lib/api";
import { vehiculeData } from "@/lib/services/vehicules";
import { vehiculeSchema } from "@/lib/validators/vehicule";

/** Modification du véhicule (les propriétaires se gèrent à part : /api/vehicules/[id]/proprietaires). */
export const PATCH = route<ReturnType<typeof vehiculeSchema.parse>, undefined, { id: string }>(
  { permission: ["update", "vehicule"], body: vehiculeSchema },
  async ({ body, params }) => {
    const { id } = idParam.parse(params);
    const { clientId: _proprietaire, ...data } = vehiculeData(body);
    void _proprietaire;
    await db.vehicule.update({ where: { id }, data });
    return { id };
  },
);
