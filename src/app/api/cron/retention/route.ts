import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api";
import { verifierCron } from "@/lib/cron";
import { ApiError } from "@/lib/errors";
import { db } from "@/lib/db";
import { appliquerRetention } from "@/lib/services/retention";
import { avecGarage, sansCloisonnement } from "@/lib/tenant";

// Planifié chaque mois (voir README) : purge RGPD des anciens messages et clients inactifs.
export async function GET(req: NextRequest) {
  try {
    verifierCron(req);
    // Chaque garage avec ses propres durées de conservation (Paramètres), dans son propre contexte.
    const garages = await sansCloisonnement(() => db.garage.findMany({ select: { id: true } }));
    const resultats = [];
    for (const g of garages) resultats.push({ garageId: g.id, ...(await avecGarage(g.id, () => appliquerRetention())) });
    return NextResponse.json({ data: resultats });
  } catch (e) {
    if (e instanceof ApiError) return jsonError(e.status, e.message, e.code);
    console.error("[cron retention] erreur");
    return jsonError(500, "Erreur interne", "INTERNE");
  }
}
