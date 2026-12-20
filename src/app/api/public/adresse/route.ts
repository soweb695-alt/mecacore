import { NextResponse, type NextRequest } from "next/server";
import { rechercherAdresses } from "@/lib/integrations/adresse";
import { clientIp, enregistrerEchec, estBloque } from "@/lib/rate-limit";
import { lireInvitation } from "@/lib/services/invitations";

/**
 * Suggestions d'adresses pour le formulaire d'inscription (sans connexion) : réservées à un lien d'inscription
 * valide, et limitées par poste (300 recherches / 15 min).
 */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 200);
  const jeton = (req.nextUrl.searchParams.get("jeton") ?? "").slice(0, 200);
  if (!(await lireInvitation(jeton)).ok) return NextResponse.json({ error: { code: "LIEN_INVALIDE", message: "Lien d'inscription invalide" } }, { status: 403 });
  const cle = `adresse:${clientIp(Object.fromEntries(req.headers))}`;
  if (await estBloque(cle, 300)) return NextResponse.json({ data: [] });
  await enregistrerEchec(cle);
  return NextResponse.json({ data: await rechercherAdresses(q) });
}
