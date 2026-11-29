import { routeSuperAdmin } from "@/lib/api-super-admin";
import { creerInvitation, listerInvitations } from "@/lib/services/invitations";
import { invitationSchema } from "@/lib/validators/garages";

export const GET = routeSuperAdmin({}, () => listerInvitations());

/** Nouveau lien d'inscription (7 jours, une seule utilisation) : envoyé par e-mail et renvoyé pour être copié. */
export const POST = routeSuperAdmin({ body: invitationSchema }, ({ body }) => creerInvitation(body));
