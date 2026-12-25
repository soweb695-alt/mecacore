import { NextResponse } from "next/server";
import { idParam, route } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { pdfAvoir } from "@/lib/pdf/avoir";

export const GET = route<undefined, undefined, { id: string }>({ permission: ["read", "facture"] }, async ({ params }) => {
  const r = await pdfAvoir(idParam.parse(params).id);
  if (!r) throw new ApiError(404, "Avoir introuvable", "INTROUVABLE");
  return new NextResponse(Buffer.from(r.pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${r.nom}.pdf"`, "Cache-Control": "private, no-store" },
  });
});
