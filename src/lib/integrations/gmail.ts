import "server-only";
import nodemailer from "nodemailer";
import type { EnvoiResultat } from "@/lib/integrations/brevo";

/**
 * Envoi par le compte Gmail du garage (serveur SMTP de Google, avec un mot de passe d'application) : l'e-mail
 * part réellement de Gmail, il passe donc les contrôles anti-usurpation (DKIM / DMARC) des destinataires.
 * Limite Google : environ 500 e-mails par jour.
 */
const transport = (adresse: string, motDePasse: string) =>
  nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: adresse, pass: motDePasse.replace(/\s+/g, "") },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

/** Message d'erreur compréhensible (sans donnée sensible). */
export function erreurGmail(e: unknown): string {
  const err = e as { code?: string; responseCode?: number; response?: string };
  if (err?.code === "EAUTH" || err?.responseCode === 535 || err?.responseCode === 534)
    return "Gmail : adresse ou mot de passe d'application refusé par Google (vérifiez la validation en 2 étapes et le mot de passe d'application)";
  if (err?.responseCode === 550 || err?.responseCode === 554) return `Gmail : envoi refusé par Google${err.response ? ` (${String(err.response).slice(0, 160)})` : ""}`;
  if (err?.responseCode === 421 || err?.responseCode === 454) return "Gmail : trop d'envois, réessayez plus tard (limite quotidienne de Google)";
  if (err?.code === "ETIMEDOUT" || err?.code === "ECONNECTION" || err?.code === "ESOCKET") return "Gmail : serveur de Google injoignable";
  return "Gmail : l'e-mail n'a pas pu être envoyé";
}

/** Vérifie l'adresse et le mot de passe d'application auprès de Google, sans rien envoyer. */
export async function verifierGmail(adresse: string, motDePasse: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  try {
    await transport(adresse, motDePasse).verify();
    return { ok: true };
  } catch (e) {
    return { ok: false, erreur: erreurGmail(e) };
  }
}

export async function envoyerEmailGmail(
  config: { adresse: string; motDePasse: string },
  opts: { to: string; subject: string; html: string; attachments?: { name: string; content: Buffer }[]; headers?: Record<string, string>; nomExpediteur?: string; repondreA?: string },
): Promise<EnvoiResultat> {
  try {
    const info = await transport(config.adresse, config.motDePasse).sendMail({
      from: { name: (opts.nomExpediteur?.trim() || "Garage").slice(0, 70), address: config.adresse },
      to: opts.to,
      ...(opts.repondreA && opts.repondreA.toLowerCase() !== config.adresse.toLowerCase() ? { replyTo: opts.repondreA } : {}),
      subject: opts.subject,
      html: opts.html,
      headers: opts.headers,
      attachments: opts.attachments?.map((a) => ({ filename: a.name, content: a.content })),
    });
    return { ok: true, messageId: typeof info.messageId === "string" ? info.messageId.slice(0, 200) : undefined };
  } catch (e) {
    return { ok: false, erreur: erreurGmail(e) };
  }
}
