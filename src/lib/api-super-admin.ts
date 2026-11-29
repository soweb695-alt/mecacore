import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { jsonError } from "@/lib/api";
import { lireJson } from "@/lib/body";
import { ApiError } from "@/lib/errors";
import { getSuperAdmin } from "@/lib/session";

/** Routes du Super Admin : session Super Admin obligatoire (jamais un compte de garage), même origine, corps validé. */
export function routeSuperAdmin<B = undefined>(options: { body?: ZodType<B> }, fn: (ctx: { req: NextRequest; body: B; params: Record<string, string> }) => Promise<unknown>) {
  return async (req: NextRequest, routeCtx: { params: Promise<Record<string, string>> }) => {
    try {
      if (!["GET", "HEAD"].includes(req.method)) {
        const origin = req.headers.get("origin");
        const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
        if (origin && new URL(origin).host !== host) throw new ApiError(403, "Origine non autorisée", "CSRF");
      }
      if (!(await getSuperAdmin())) throw new ApiError(403, "Réservé au Super Admin", "INTERDIT");
      let body = undefined as B;
      if (options.body) {
        const raw = await lireJson(req, 100_000);
        if (raw === null) throw new ApiError(400, "Corps JSON invalide", "JSON_INVALIDE");
        body = options.body.parse(raw);
      }
      const r = await fn({ req, body, params: await routeCtx.params });
      if (r instanceof Response) return r;
      return NextResponse.json({ data: r ?? null });
    } catch (e) {
      if (e instanceof ApiError) return jsonError(e.status, e.message, e.code, e.details);
      if (e instanceof ZodError) return jsonError(400, e.issues[0]?.message ?? "Données invalides", "VALIDATION");
      if ((e as { code?: string })?.code === "P2002") return jsonError(409, "Cette adresse e-mail est déjà utilisée par un compte MecaCore.", "EMAIL_UTILISE");
      console.error("[super-admin] erreur interne :", e instanceof Error ? e.name : "inconnue");
      return jsonError(500, "Une erreur est survenue. Réessayez.", "INTERNE");
    }
  };
}
