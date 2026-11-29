import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { APP_NAME } from "@/lib/app";
import { db } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { envoyerEmailBrevo } from "@/lib/integrations/brevo";
import { esc } from "@/lib/messages/templates";
import { creerGarage } from "@/lib/services/garages";
import { sansCloisonnement } from "@/lib/tenant";
import type { InscriptionInvitationInput } from "@/lib/validators/garages";

/**
 * Liens d'inscription : seul le Super Admin en crée. Un lien est personnel (e-mail de connexion imposé), valable
 * 7 jours et utilisable une seule fois. Seule l'empreinte du jeton est enregistrée : le lien complet n'est affiché
 * qu'à la création (ou au renvoi, qui crée un nouveau lien et désactive l'ancien).
 */
export const VALIDITE_JOURS = 7;

const empreinte = (jeton: string) => createHash("sha256").update(jeton).digest("hex");
const nouveauJeton = () => randomBytes(32).toString("base64url");
const urlBase = () => (process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const lienInscription = (jeton: string) => `${urlBase()}/inscription?jeton=${encodeURIComponent(jeton)}`;
const expiration = () => new Date(Date.now() + VALIDITE_JOURS * 86_400_000);

export type EtatInvitation = "EN_ATTENTE" | "UTILISE" | "EXPIRE" | "ANNULE";
export interface InvitationListe {
  id: string;
  email: string;
  nomGarage: string;
  envoyeLe: string;
  expireLe: string;
  etat: EtatInvitation;
}
/** Résultat d'une création ou d'un renvoi : le lien à copier et le sort de l'e-mail. */
export interface InvitationEnvoyee {
  id: string;
  lien: string;
  email: "envoye" | "non_configure" | "echec";
}

const etat = (i: { utiliseLe: Date | null; annuleLe: Date | null; expireLe: Date }): EtatInvitation =>
  i.utiliseLe ? "UTILISE" : i.annuleLe ? "ANNULE" : i.expireLe.getTime() <= Date.now() ? "EXPIRE" : "EN_ATTENTE";

async function emailDejaUtilise(email: string) {
  const u = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (u) throw new ApiError(409, "Cette adresse e-mail est déjà utilisée par un compte MecaCore.", "EMAIL_UTILISE");
}

async function envoyerEmailInvitation(email: string, nomGarage: string, lien: string): Promise<InvitationEnvoyee["email"]> {
  const html = `<p>Bonjour,</p>
<p>Voici votre lien personnel pour créer l'espace ${esc(APP_NAME)} de <b>${esc(nomGarage)}</b> :</p>
<p><a href="${esc(lien)}">Créer mon garage sur ${esc(APP_NAME)}</a></p>
<p>Ce lien est valable ${VALIDITE_JOURS} jours et ne peut servir qu'une fois. Vous y choisirez votre mot de passe.</p>
<p>Si le bouton ne fonctionne pas, copiez cette adresse dans votre navigateur :<br>${esc(lien)}</p>`;
  const r = await envoyerEmailBrevo({ to: email, subject: `Votre inscription à ${APP_NAME}`, html, nomExpediteur: APP_NAME, tag: "invitation-garage" });
  return r.ok ? "envoye" : r.simulation ? "non_configure" : "echec";
}

/** Super Admin : nouveau lien d'inscription, envoyé par e-mail et affiché pour être copié. */
export async function creerInvitation(input: { email: string; nomGarage: string }): Promise<InvitationEnvoyee> {
  const jeton = nouveauJeton();
  const inv = await sansCloisonnement(async () => {
    await emailDejaUtilise(input.email);
    const enAttente = await db.invitationGarage.findFirst({ where: { email: input.email, utiliseLe: null, annuleLe: null, expireLe: { gt: new Date() } }, select: { id: true } });
    if (enAttente) throw new ApiError(409, "Un lien est déjà en attente pour cette adresse : utilisez « Renvoyer » dans la liste des liens.", "INVITATION_EN_ATTENTE");
    return db.invitationGarage.create({ data: { email: input.email, nomGarage: input.nomGarage, jetonHash: empreinte(jeton), expireLe: expiration() }, select: { id: true } });
  });
  const lien = lienInscription(jeton);
  return { id: inv.id, lien, email: await envoyerEmailInvitation(input.email, input.nomGarage, lien) };
}

/** Super Admin : renvoi = nouveau lien (7 jours de plus) ; l'ancien lien ne fonctionne plus. */
export async function renvoyerInvitation(id: string): Promise<InvitationEnvoyee> {
  const jeton = nouveauJeton();
  const inv = await sansCloisonnement(async () => {
    const i = await db.invitationGarage.findUnique({ where: { id } });
    if (!i) throw new ApiError(404, "Lien introuvable", "INTROUVABLE");
    if (i.utiliseLe) throw new ApiError(409, "Ce lien a déjà été utilisé : le garage est inscrit.", "INVITATION_UTILISEE");
    await emailDejaUtilise(i.email);
    return db.invitationGarage.update({ where: { id }, data: { jetonHash: empreinte(jeton), expireLe: expiration(), envoyeLe: new Date(), annuleLe: null } });
  });
  const lien = lienInscription(jeton);
  return { id, lien, email: await envoyerEmailInvitation(inv.email, inv.nomGarage, lien) };
}

/** Super Admin : annule un lien en attente. */
export async function annulerInvitation(id: string) {
  return sansCloisonnement(async () => {
    const r = await db.invitationGarage.updateMany({ where: { id, utiliseLe: null }, data: { annuleLe: new Date() } });
    if (r.count === 0) throw new ApiError(404, "Lien introuvable ou déjà utilisé", "INTROUVABLE");
    return { id };
  });
}

/** Super Admin : les liens envoyés, du plus récent au plus ancien. */
export async function listerInvitations(): Promise<InvitationListe[]> {
  const liste = await sansCloisonnement(() => db.invitationGarage.findMany({ orderBy: { envoyeLe: "desc" }, take: 200 }));
  return liste.map((i) => ({ id: i.id, email: i.email, nomGarage: i.nomGarage, envoyeLe: i.envoyeLe.toISOString(), expireLe: i.expireLe.toISOString(), etat: etat(i) }));
}

/** Page d'inscription : le lien est-il utilisable ? (e-mail imposé et nom du garage pré-rempli) */
export async function lireInvitation(jeton: string): Promise<{ ok: true; email: string; nomGarage: string } | { ok: false; raison: Exclude<EtatInvitation, "EN_ATTENTE"> | "INCONNU" }> {
  if (!jeton || jeton.length > 200) return { ok: false, raison: "INCONNU" };
  const i = await sansCloisonnement(() => db.invitationGarage.findUnique({ where: { jetonHash: empreinte(jeton) } }));
  if (!i) return { ok: false, raison: "INCONNU" };
  const e = etat(i);
  return e === "EN_ATTENTE" ? { ok: true, email: i.email, nomGarage: i.nomGarage } : { ok: false, raison: e };
}

const MESSAGES_LIEN: Record<Exclude<EtatInvitation, "EN_ATTENTE"> | "INCONNU", string> = {
  INCONNU: "Ce lien d'inscription n'est pas valide.",
  UTILISE: "Ce lien d'inscription a déjà été utilisé. Connectez-vous avec votre e-mail et votre mot de passe.",
  EXPIRE: "Ce lien d'inscription a expiré. Demandez-en un nouveau.",
  ANNULE: "Ce lien d'inscription a été annulé. Demandez-en un nouveau.",
};
export const messageLien = (raison: keyof typeof MESSAGES_LIEN) => MESSAGES_LIEN[raison];

/**
 * Inscription avec un lien : le lien est réservé (une seule utilisation, même en cas de double envoi), puis le garage
 * est créé avec l'e-mail de l'invitation. En cas d'échec de la création, le lien redevient utilisable.
 */
export async function inscrireAvecInvitation(input: InscriptionInvitationInput) {
  const lien = await lireInvitation(input.jeton);
  if (!lien.ok) throw new ApiError(410, messageLien(lien.raison), "LIEN_INVALIDE");
  const hash = empreinte(input.jeton);
  const reserve = await sansCloisonnement(() => db.invitationGarage.updateMany({ where: { jetonHash: hash, utiliseLe: null, annuleLe: null, expireLe: { gt: new Date() } }, data: { utiliseLe: new Date() } }));
  if (reserve.count !== 1) throw new ApiError(410, messageLien("UTILISE"), "LIEN_INVALIDE");
  try {
    const { jeton: _jeton, ...garage } = input;
    void _jeton;
    const { id } = await creerGarage({ ...garage, adminEmail: lien.email }, { inscriptionPublique: true });
    await sansCloisonnement(() => db.invitationGarage.update({ where: { jetonHash: hash }, data: { garageId: id } }));
    return { id, email: lien.email };
  } catch (e) {
    await sansCloisonnement(() => db.invitationGarage.update({ where: { jetonHash: hash }, data: { utiliseLe: null } }));
    throw e;
  }
}
