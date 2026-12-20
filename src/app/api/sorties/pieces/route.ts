import { route } from "@/lib/api";
import { piecesPourSortie } from "@/lib/services/sorties";
import { recherchePieceQuery } from "@/lib/validators/sortie";

/** Pièces pour une sortie : référence, nom, stock (sans prix : accessible à l'atelier). */
export const GET = route({ permission: ["create", "sortie"], query: recherchePieceQuery }, async ({ query }) => piecesPourSortie(query.q));
