import { z } from "zod";
import { motDePasse } from "./collaborateur";
import { garageSchema } from "./parametres";

/** Inscription d'un garage (formulaire public ou Super Admin) : le garage et son premier administrateur. */
export const inscriptionSchema = garageSchema
  .pick({ nomGarage: true, adresse: true, telephone: true, email: true, siret: true, tvaNumber: true })
  .extend({
    adminPrenom: z.string().trim().min(1, "Le prénom est requis").max(60),
    adminNom: z.string().trim().min(1, "Le nom est requis").max(60),
    adminEmail: z.string().trim().toLowerCase().email("Adresse e-mail invalide").max(254),
    adminMotDePasse: motDePasse,
  });
export type InscriptionInput = z.infer<typeof inscriptionSchema>;

/** Super Admin : statut d'accès et abonnement d'un garage. */
export const garageAdminSchema = z.object({
  statut: z.enum(["ACTIF", "SUSPENDU"]).optional(),
  abonnement: z.enum(["ESSAI", "ACTIF", "SUSPENDU"]).optional(),
  finEssai: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide")]).nullable().optional(),
});
