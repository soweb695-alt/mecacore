import "server-only";

export interface EnvoiResultat {
  ok: boolean;
  simulation?: boolean;
  erreur?: string;
  /** Identifiant Brevo du message accepté (à retrouver dans Brevo › Logs transactionnels). */
  messageId?: string;
}

const API = "https://api.brevo.com/v3";

/**
 * Configuration : clé API (environnement) et adresse d'expédition, qui doit être validée dans Brevo.
 * L'adresse saisie dans Paramètres › Communication (`expediteurParametre`) remplace BREVO_SENDER_EMAIL.
 */
export function configBrevo(expediteurParametre?: string | null): { cle: string; expediteur: string } | null {
  const cle = process.env.BREVO_API_KEY?.trim();
  const expediteur = expediteurParametre?.trim() || process.env.BREVO_SENDER_EMAIL?.trim();
  return cle && expediteur ? { cle, expediteur } : null;
}

/** Ce qui manque pour envoyer (affiché dans « Mon Garage ») ; tableau vide si tout est configuré. */
export function manquesBrevo(expediteurParametre?: string | null): string[] {
  return [!process.env.BREVO_API_KEY?.trim() && "BREVO_API_KEY", !(expediteurParametre?.trim() || process.env.BREVO_SENDER_EMAIL?.trim()) && "BREVO_SENDER_EMAIL"].filter((x): x is string => !!x);
}

/** Message d'erreur de Brevo (« Key not found », « sender not valid »…) : utile au diagnostic, sans donnée sensible. */
async function erreurBrevo(res: Response): Promise<string> {
  let detail = "";
  try {
    const corps = (await res.json()) as { message?: unknown; code?: unknown };
    if (typeof corps?.message === "string") detail = corps.message.slice(0, 200);
  } catch {
    /* corps vide ou non JSON */
  }
  const sens: Record<number, string> = { 400: "requête refusée", 401: "clé API invalide", 403: "accès refusé (compte ou IP non autorisés)", 429: "trop d'envois, réessayez plus tard" };
  return `Brevo : réponse ${res.status}${sens[res.status] ? ` (${sens[res.status]})` : ""}${detail ? ` : ${detail}` : ""}`;
}

/**
 * E-mail transactionnel via l'API REST Brevo. Sans clé ou sans adresse d'expédition : mode simulation (rien n'est envoyé).
 * Expéditeur : `expediteur` (Paramètres › Communication) ou BREVO_SENDER_EMAIL, avec `nomExpediteur` ; les réponses vont à `repondreA`.
 */
export async function envoyerEmailBrevo(opts: {
  to: string;
  subject: string;
  html: string;
  attachments?: { name: string; content: Buffer }[];
  headers?: Record<string, string>;
  /** Nom affiché de l'expéditeur (Paramètres › Communication, sinon nom du garage). */
  nomExpediteur?: string;
  /** Adresse d'expédition (Paramètres › Communication) ; vide : BREVO_SENDER_EMAIL. Doit être validée dans Brevo. */
  expediteur?: string | null;
  /** Adresse de réponse (e-mail du garage). */
  repondreA?: string;
  /** Étiquette Brevo (statistiques par type d'e-mail). */
  tag?: string;
}): Promise<EnvoiResultat> {
  const config = configBrevo(opts.expediteur);
  if (!config) return { ok: false, simulation: true, erreur: `Brevo non configuré (manque ${manquesBrevo(opts.expediteur).join(" et ")}) : mode simulation` };
  try {
    const res = await fetch(`${API}/smtp/email`, {
      method: "POST",
      headers: { "api-key": config.cle, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { email: config.expediteur, name: (opts.nomExpediteur?.trim() || "Garage").slice(0, 70) },
        to: [{ email: opts.to }],
        ...(opts.repondreA ? { replyTo: { email: opts.repondreA } } : {}),
        subject: opts.subject,
        htmlContent: opts.html,
        ...(opts.tag ? { tags: [opts.tag] } : {}),
        ...(opts.headers ? { headers: opts.headers } : {}),
        ...(opts.attachments?.length ? { attachment: opts.attachments.map((a) => ({ name: a.name, content: a.content.toString("base64") })) } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, erreur: await erreurBrevo(res) };
    let messageId: string | undefined;
    try {
      const corps = (await res.json()) as { messageId?: unknown };
      if (typeof corps?.messageId === "string") messageId = corps.messageId.slice(0, 200);
    } catch {
      /* réponse sans corps */
    }
    return { ok: true, messageId };
  } catch {
    return { ok: false, erreur: "Brevo : service injoignable" };
  }
}

/** Vérifie la clé API (compte Brevo) sans rien envoyer. */
export async function verifierCompteBrevo(): Promise<{ ok: true; compte: string | null; entreprise: string | null; restreint?: boolean } | { ok: false; erreur: string }> {
  const cle = process.env.BREVO_API_KEY?.trim();
  if (!cle) return { ok: false, erreur: "Clé BREVO_API_KEY absente" };
  try {
    const res = await fetch(`${API}/account`, { headers: { "api-key": cle, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      const erreur = await erreurBrevo(res);
      // Clé aux droits limités : reconnue par Brevo, mais sans accès aux informations du compte (l'envoi peut marcher).
      if (res.status === 403 && /not authorized for resource/i.test(erreur)) return { ok: true, compte: null, entreprise: null, restreint: true };
      return { ok: false, erreur };
    }
    const c = (await res.json()) as { email?: string; companyName?: string };
    return { ok: true, compte: c.email ?? "compte Brevo", entreprise: c.companyName ?? null };
  } catch {
    return { ok: false, erreur: "Brevo : service injoignable" };
  }
}
