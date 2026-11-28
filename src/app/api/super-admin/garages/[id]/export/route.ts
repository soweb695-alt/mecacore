import { NextResponse } from "next/server";
import { routeSuperAdmin } from "@/lib/api-super-admin";
import { ApiError } from "@/lib/errors";
import { facturesVersPdf, facturesVersXlsx } from "@/lib/export-factures";
import { facturesDuGarage } from "@/lib/services/garages";
import { avecGarage } from "@/lib/tenant";

/** Export des factures émises d'un garage (Excel ou PDF groupé), à lui remettre avant une suppression. */
export const GET = routeSuperAdmin({}, async ({ req, params }) => {
  const format = req.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
  const ids = await facturesDuGarage(params.id);
  if (ids.length === 0) throw new ApiError(404, "Ce garage n'a aucune facture émise", "AUCUNE_FACTURE");
  const contenu = await avecGarage(params.id, async () => (format === "pdf" ? facturesVersPdf(ids) : facturesVersXlsx(ids)));
  return new NextResponse(new Uint8Array(contenu), {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="factures-${params.id}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
});
