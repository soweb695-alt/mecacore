import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { lireJson } from "@/lib/body";
import { ApiError } from "@/lib/errors";
import { clientIp, enregistrerEchec, estBloque } from "@/lib/rate-limit";
import { creerGarage } from "@/lib/services/garages";
import { inscriptionSchema } from "@/lib/validators/garages";

/** Inscriptions par IP : 3 par fenêtre de 15 minutes (formulaire public). */
const MAX_INSCRIPTIONS = 3;

const erreur = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

/**
 * « Créer mon garage » : formulaire public (sans connexion). Crée le garage et son administrateur, accès immédiat.
 * Le garage ne peut pas être supprimé par son inscrit (seul le Super Admin le peut).
 */
export async function POST(req: NextRequest) {
  try {
    const cle = `inscription:${clientIp(Object.fromEntries(req.headers))}`;
    if (await estBloque(cle, MAX_INSCRIPTIONS)) return erreur(429, "TROP_DE_TENTATIVES", "Trop d'inscriptions depuis ce poste. Réessayez dans 15 minutes.");
    await enregistrerEchec(cle);
    const brut = await lireJson(req, 10_000);
    if (brut === null) return erreur(400, "JSON_INVALIDE", "Formulaire invalide");
    const input = inscriptionSchema.parse(brut);
    await creerGarage(input, { inscriptionPublique: true });
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    if (e instanceof ApiError) return erreur(e.status, e.code, e.message);
    if (e instanceof ZodError) return erreur(400, "VALIDATION", e.issues[0]?.message ?? "Formulaire invalide");
    if ((e as { code?: string })?.code === "P2002") return erreur(409, "EMAIL_UTILISE", "Cette adresse e-mail est déjà utilisée par un compte MecaCore.");
    console.error("[inscription] erreur", e instanceof Error ? e.name : "inconnue");
    return erreur(500, "INTERNE", "Une erreur est survenue. Réessayez.");
  }
}
