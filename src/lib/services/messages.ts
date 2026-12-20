import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { dechiffrer } from "@/lib/chiffrement";
import { envoyerEmailBrevo } from "@/lib/integrations/brevo";
import { envoyerEmailGmail } from "@/lib/integrations/gmail";
import { envoyerSmsPartner } from "@/lib/integrations/sms-partner";
import { garageCourant } from "@/lib/tenant";

interface Envoi {
  /** Clé d'idempotence : un même événement n'est envoyé qu'une fois (ex. « rdv:ID:J-1 »). */
  cle: string;
  clientId?: string | null;
  template: string;
  destinataire: string;
  /** true pour un message marketing : exige le consentement RGPD du client. */
  marketing?: boolean;
}

/** Réserve l'envoi : renvoie false si l'événement a déjà été traité (cron exécuté deux fois). */
async function reserver(e: Envoi, canal: "EMAIL" | "SMS", contenu: string): Promise<boolean> {
  try {
    await db.messageLog.create({
      data: { cle: e.cle, clientId: e.clientId ?? null, canal, template: e.template, statut: "EN_COURS", contenu, destinataire: e.destinataire },
    });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      // Nouvelle tentative autorisée uniquement si l'envoi précédent a échoué.
      const r = await db.messageLog.updateMany({ where: { cle: e.cle, statut: "ECHEC" }, data: { statut: "EN_COURS" } });
      return r.count === 1;
    }
    throw err;
  }
}

async function verifierConsentement(e: Envoi): Promise<boolean> {
  if (!e.marketing) return true;
  if (!e.clientId) return false;
  const c = await db.client.findUnique({ where: { id: e.clientId }, select: { marketingOptIn: true, anonymiseLe: true } });
  return !!c?.marketingOptIn && !c.anonymiseLe;
}

async function finaliser(cle: string, r: { ok: boolean; simulation?: boolean; erreur?: string; messageId?: string }) {
  await db.messageLog.update({
    where: { cle },
    // Envoi accepté : l'identifiant du message est gardé (Brevo › Logs transactionnels, ou « Messages envoyés » de Gmail).
    data: { statut: r.ok ? "ENVOYE" : r.simulation ? "IGNORE" : "ECHEC", erreur: r.ok ? (r.messageId ? `Réf. ${r.messageId}` : null) : (r.erreur ?? null) },
  });
}

export type ResultatEnvoi = "envoye" | "simulation" | "deja" | "refuse" | "echec";

export async function envoyerEmail(e: Envoi & { subject: string; html: string; attachments?: { name: string; content: Buffer }[]; headers?: Record<string, string> }): Promise<ResultatEnvoi> {
  if (!(await verifierConsentement(e))) return "refuse";
  if (!(await reserver(e, "EMAIL", e.subject))) return "deja";
  // Expéditeur : Paramètres › Communication (nom et adresse), sinon nom du garage et adresse de l'hébergeur.
  // Les réponses du client arrivent sur l'e-mail du garage (« Mon Garage »).
  const g = await db.parametreGarage.findUnique({
    where: { tenantId: await garageCourant() },
    select: { nomGarage: true, email: true, expediteurNom: true, expediteurEmail: true, gmailAdresse: true, gmailMotDePasse: true },
  });
  // Compte Gmail du garage configuré (Mon Garage › Envoi des e-mails) : envoi par Gmail ; sinon par Brevo.
  const gmail = g?.gmailAdresse ? dechiffrer(g.gmailMotDePasse) : null;
  if (g?.gmailAdresse && !gmail) {
    const r = { ok: false, erreur: "Gmail : mot de passe d'application illisible, ressaisissez-le dans Mon Garage › Envoi des e-mails" };
    await finaliser(e.cle, r);
    return "echec";
  }
  const r = gmail
    ? await envoyerEmailGmail(
        { adresse: g!.gmailAdresse!, motDePasse: gmail },
        { to: e.destinataire, subject: e.subject, html: e.html, attachments: e.attachments, headers: e.headers, nomExpediteur: g?.expediteurNom?.trim() || g?.nomGarage, repondreA: g?.email || undefined },
      )
    : await envoyerEmailBrevo({
    to: e.destinataire,
    subject: e.subject,
    html: e.html,
    attachments: e.attachments,
    headers: e.headers,
    nomExpediteur: g?.expediteurNom?.trim() || g?.nomGarage,
    expediteur: g?.expediteurEmail,
    repondreA: g?.email || undefined,
    tag: e.template,
  });
  await finaliser(e.cle, r);
  return r.ok ? "envoye" : r.simulation ? "simulation" : "echec";
}

export async function envoyerSms(e: Envoi & { message: string }): Promise<ResultatEnvoi> {
  if (!(await verifierConsentement(e))) return "refuse";
  if (!(await reserver(e, "SMS", e.message))) return "deja";
  const r = await envoyerSmsPartner({ to: e.destinataire, message: e.message });
  await finaliser(e.cle, r);
  return r.ok ? "envoye" : r.simulation ? "simulation" : "echec";
}
