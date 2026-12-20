import { z } from "zod";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { ajouterProprietaireTx } from "@/lib/services/proprietaires";
import { rechercherVehicules, vehiculeData } from "@/lib/services/vehicules";
import { vehiculeSchema } from "@/lib/validators/vehicule";

export const GET = route(
  { permission: ["read", "vehicule"], query: z.object({ clientId: z.string().max(40).optional(), q: z.string().trim().max(60).optional() }) },
  async ({ query }) => rechercherVehicules({ q: query.q, clientId: query.clientId, take: 30 }),
);

export const POST = route({ permission: ["create", "vehicule"], body: vehiculeSchema }, async ({ body }) =>
  db.$transaction(async (tx) => {
    const v = await tx.vehicule.create({ data: { ...vehiculeData(body), clientId: null }, select: { id: true } });
    // Le client choisi devient le premier propriétaire (historique des propriétaires).
    if (body.clientId) await ajouterProprietaireTx(tx, v.id, body.clientId);
    return { id: v.id };
  }),
);
