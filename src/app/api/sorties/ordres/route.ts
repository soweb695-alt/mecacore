import { route } from "@/lib/api";
import { ordresPourSortie } from "@/lib/services/sorties";

/** Ordres de réparation en cours à indiquer sur une sortie (technicien : les siens). */
export const GET = route({ permission: ["create", "sortie"] }, async ({ user }) => ordresPourSortie(user));
