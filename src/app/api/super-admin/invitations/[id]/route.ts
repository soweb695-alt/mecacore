import { routeSuperAdmin } from "@/lib/api-super-admin";
import { annulerInvitation, renvoyerInvitation } from "@/lib/services/invitations";

/** Renvoyer : nouveau lien (l'ancien ne fonctionne plus), valable 7 jours. */
export const POST = routeSuperAdmin({}, ({ params }) => renvoyerInvitation(params.id));

/** Annuler un lien en attente. */
export const DELETE = routeSuperAdmin({}, ({ params }) => annulerInvitation(params.id));
