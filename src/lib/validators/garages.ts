import { z } from "zod";
import { motDePasse } from "./collaborateur";
import { garageSchema } from "./parametres";

/** Création d'un garage (lien d'inscription ou Super Admin) : le garage et son premier administrateur. */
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

/** Inscription avec un lien du Super Admin : l'e-mail de connexion est celui de l'invitation (non saisi). */
export const inscriptionInvitationSchema = inscriptionSchema.omit({ adminEmail: true }).extend({ jeton: z.string().min(10).max(200) });
export type InscriptionInvitationInput = z.infer<typeof inscriptionInvitationSchema>;

/** Super Admin : nouveau lien d'inscription. */
export const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide").max(254),
  nomGarage: z.string().trim().min(2, "Le nom du garage est requis").max(120),
});
