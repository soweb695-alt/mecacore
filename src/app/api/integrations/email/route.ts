import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, route } from "@/lib/api";
import { manquesBrevo, verifierCompteBrevo } from "@/lib/integrations/brevo";
import { envoyerEmail } from "@/lib/services/messages";
import { garageCourant } from "@/lib/tenant";

/** État de la connexion Brevo (administrateur) : configuration présente et clé API acceptée par Brevo. */
export const GET = route({ permission: ["update", "parametre"] }, async () => {
  const p = await db.parametreGarage.findUnique({ where: { tenantId: await garageCourant() }, select: { expediteurEmail: true } });
  const manques = manquesBrevo(p?.expediteurEmail);
  const compte = manques.includes("BREVO_API_KEY") ? null : await verifierCompteBrevo();
  return { manques, expediteur: p?.expediteurEmail?.trim() || process.env.BREVO_SENDER_EMAIL?.trim() || null, compte };
});

/** Adresse d'expédition réellement utilisée : le compte Gmail du garage, sinon l'expéditeur Brevo. */
const expediteurUtilise = (g?: { gmailAdresse?: string | null; expediteurEmail?: string | null } | null) => g?.gmailAdresse || g?.expediteurEmail?.trim() || process.env.BREVO_SENDER_EMAIL?.trim() || null;

const testSchema = z.object({ destinataire: z.string().trim().toLowerCase().email("Adresse e-mail invalide").max(120) });

/** E-mail de test réel (administrateur), tracé dans l'historique des messages. */
export const POST = route({ permission: ["update", "parametre"], body: testSchema }, async ({ body }) => {
  const g = await db.parametreGarage.findUnique({ where: { tenantId: await garageCourant() }, select: { nomGarage: true, expediteurEmail: true, gmailAdresse: true } });
  // Clé propre au garage : la clé d'envoi est unique sur toute la plateforme (sinon le 2e garage serait bloqué).
  const prefixe = `test_email:${await garageCourant()}:`;
  const n = (await db.messageLog.count({ where: { cle: { startsWith: prefixe } } })) + 1;
  const res = await envoyerEmail({
    cle: `${prefixe}${n}`,
    template: "test_email",
    destinataire: body.destinataire,
    subject: `Test d'envoi · ${g?.nomGarage ?? "Garage"}`,
    html: `<p>Cet e-mail confirme que ${g?.nomGarage ?? "le garage"} peut envoyer des e-mails (devis, factures, véhicule prêt, rappels)${g?.gmailAdresse ? ` depuis ${g.gmailAdresse}` : " via Brevo"}.</p><p>Répondez à ce message pour vérifier que les réponses arrivent bien sur l'adresse du garage.</p>`,
  });
  const log = await db.messageLog.findUnique({ where: { cle: `${prefixe}${n}` }, select: { erreur: true } });
  if (res === "envoye") return { ok: true, expediteur: expediteurUtilise(g), suivi: log?.erreur ?? null };
  if (res === "simulation") throw new ApiError(503, `Envoi impossible : ${log?.erreur ?? "Brevo non configuré"}`, "EMAIL_NON_CONFIGURE");
  throw new ApiError(502, log?.erreur ?? "L'e-mail n'a pas pu être envoyé", "EMAIL_ECHEC");
});
