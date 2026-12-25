import { idParam, route } from "@/lib/api";
import { modifierDemandeDevis, supprimerDemandeDevis } from "@/lib/services/demandes-devis";
import { demandeDevisSchema, type DemandeDevisInput } from "@/lib/validators/demande-devis";

export const PUT = route<DemandeDevisInput, undefined, { id: string }>({ permission: ["create", "devis"], body: demandeDevisSchema }, async ({ body, params }) => modifierDemandeDevis(idParam.parse(params).id, body));

export const DELETE = route<undefined, undefined, { id: string }>({ permission: ["create", "devis"] }, async ({ params }) => supprimerDemandeDevis(idParam.parse(params).id));
