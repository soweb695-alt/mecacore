import { route } from "@/lib/api";
import { creerDemandeDevis } from "@/lib/services/demandes-devis";
import { demandeDevisSchema, type DemandeDevisInput } from "@/lib/validators/demande-devis";

export const POST = route<DemandeDevisInput>({ permission: ["create", "devis"], body: demandeDevisSchema }, async ({ body, user }) => creerDemandeDevis(user.id, body));
