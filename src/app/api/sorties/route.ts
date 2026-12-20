import { route } from "@/lib/api";
import { listerSorties, sortirPiece } from "@/lib/services/sorties";
import { sortieSchema, sortiesQuery } from "@/lib/validators/sortie";

/** Historique des sorties pour le garage (technicien : les siennes). */
export const GET = route({ permission: ["read", "sortie"], query: sortiesQuery }, async ({ query, user }) => listerSorties(user, query.page));

/** Sortie de pièces pour le garage (consommables), non facturée. */
export const POST = route({ permission: ["create", "sortie"], body: sortieSchema }, async ({ body, user }) => sortirPiece(user, body));
