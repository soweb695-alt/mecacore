import { z } from "zod";
import { idStr, optStr } from "./common";

/** Champs d'une ligne (devis et facture). */
const ligneChamps = z.object({
  type: z.enum(["MAIN_OEUVRE", "FORFAIT", "PIECE", "FRAIS_DIVERS"]),
  designation: z.string().trim().min(1, "La désignation est requise").max(200),
  /** Section du document (titre libre) : les lignes consécutives de même section forment un groupe avec son total. */
  section: z
    .string()
    .trim()
    .max(80, "Titre de section : 80 caractères maximum")
    .nullable()
    .optional(),
  /** Descriptif imprimé sous la désignation (pré-rempli depuis le tarif, modifiable pour ce document). */
  description: z
    .string()
    .trim()
    .max(1500, "Descriptif : 1 500 caractères maximum")
    .nullable()
    .optional(),
  quantite: z.number().positive("La quantité doit être positive").max(10000),
  prixUnitaireHT: z.number().min(0, "Prix invalide").max(100000),
  /** Prix unitaire TTC saisi : il fait foi (le HT en est déduit côté serveur). Absent : déduit du HT. */
  prixUnitaireTTC: z
    .number()
    .min(0, "Prix invalide")
    .max(130000)
    .nullable()
    .optional(),
  /** Prix catalogue avant réduction professionnelle (lignes « Pièce » uniquement) : sert à tracer la remise. */
  prixCatalogueHT: z.number().min(0).max(100000).nullable().optional(),
  tvaRate: z.number().min(0).max(30),
  pieceId: idStr.nullable().optional(),
  /** Forfait choisi dans les tarifs : ses pièces sont décrémentées du stock à la validation. */
  tarifId: idStr.nullable().optional(),
  /** Pièces du stock rattachées depuis le descriptif : décrémentées comme les pièces d'un forfait (× quantité de la ligne). */
  piecesDescriptif: z
    .array(
      z.object({
        pieceId: idStr,
        quantite: z
          .number()
          .int("Quantité entière requise")
          .min(1, "Quantité invalide")
          .max(1000),
      }),
    )
    .max(20, "20 pièces maximum par ligne")
    .optional(),
});

type LigneBrute = z.infer<typeof ligneChamps>;
const verifierLigne = (l: LigneBrute, ctx: z.RefinementCtx) => {
  if (l.piecesDescriptif?.length && !Number.isInteger(l.quantite)) {
    ctx.addIssue({
      code: "custom",
      path: ["quantite"],
      message:
        "Une ligne avec des pièces du stock doit avoir une quantité entière",
    });
  }
  if (l.pieceId && (l.type !== "PIECE" || !Number.isInteger(l.quantite))) {
    ctx.addIssue({
      code: "custom",
      path: ["quantite"],
      message: "La quantité d'une pièce doit être un nombre entier",
    });
  }
};

export const ligneSchema = ligneChamps.superRefine(verifierLigne);

/**
 * Ligne de facture : comme une ligne de devis, mais une pièce du stock peut avoir une quantité négative
 * (pièce rapportée par le client) : elle se déduit du total et revient dans le stock à l'émission.
 */
export const ligneFactureSchema = ligneChamps
  .extend({
    quantite: z
      .number()
      .min(-10000)
      .max(10000)
      .refine((q) => q !== 0, "La quantité ne peut pas être nulle"),
  })
  .superRefine((l, ctx) => {
    verifierLigne(l, ctx);
    if (l.quantite < 0 && !(l.type === "PIECE" && l.pieceId))
      ctx.addIssue({
        code: "custom",
        path: ["quantite"],
        message:
          "Seule une pièce du stock rapportée par le client peut être en négatif",
      });
  });

/** Remise globale (devis et facture) : en € ou en %, calculée sur le total HT ou TTC. */
export const remiseGlobaleSchema = z
  .object({
    type: z.enum(["EUROS", "POURCENT"]),
    base: z.enum(["HT", "TTC"]),
    valeur: z.number().min(0, "Remise invalide").max(1_000_000),
  })
  .superRefine((r, ctx) => {
    if (r.type === "POURCENT" && r.valeur >= 100)
      ctx.addIssue({
        code: "custom",
        path: ["valeur"],
        message: "Le pourcentage doit être inférieur à 100",
      });
  });

export const devisSchema = z
  .object({
    type: z.enum(["MECANIQUE", "PIECE"]),
    clientId: idStr,
    vehiculeId: idStr.nullable().optional(),
    kilometrage: z
      .number()
      .int("Nombre entier requis")
      .min(0, "Kilométrage invalide")
      .max(3_000_000, "Kilométrage invalide")
      .nullable()
      .optional(),
    prochainCT: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide")
      .nullable()
      .optional(),
    dateValidite: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide")
      .optional(),
    lignes: z.array(ligneSchema).min(1, "Ajoutez au moins une ligne").max(60),
    /** Seuil d'alerte des pièces : alerte dans l'éditeur et bon de commande automatique à la validation. */
    priseEnCompteSeuil: z.boolean().optional(),
    /** Remise globale sur le total (reprise sur la facture). */
    remise: remiseGlobaleSchema.nullable().optional(),
    /** Modification : « Enregistrer en brouillon » repasse le devis en BROUILLON (sinon le statut ne change pas). */
    brouillon: z.boolean().optional(),
    /** Création depuis un devis à traiter : la demande quitte « À traiter ». */
    demandeId: idStr.optional(),
  })
  .superRefine((d, ctx) => {
    if (d.type === "MECANIQUE" && !d.vehiculeId) {
      ctx.addIssue({
        code: "custom",
        path: ["vehiculeId"],
        message: "Sélectionnez un véhicule",
      });
    }
  });

export type DevisInput = z.infer<typeof devisSchema>;
export type LigneInput = z.infer<typeof ligneSchema>;

export const rejetSchema = z.object({
  motif: z.string().trim().min(3, "Le motif est obligatoire").max(500),
});
const dateHeure = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Date et heure invalides");

/** Validation : un devis mécanique exige le technicien et le créneau du rendez-vous (contrôlé dans le service). */
export const validerSchema = z.object({
  mecanicienId: idStr.nullable().optional(),
  rdv: z
    .object({ debut: dateHeure, fin: dateHeure })
    .refine((r) => r.fin > r.debut, {
      path: ["fin"],
      message: "La fin doit être après le début",
    })
    .nullable()
    .optional(),
});

export const devisSearchQuery = z.object({
  q: z.string().trim().max(100).optional(),
  statut: z.enum(["BROUILLON", "ENVOYE", "VALIDE", "REJETE"]).optional(),
});

export const devisListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  statut: z.enum(["BROUILLON", "ENVOYE", "VALIDE", "REJETE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export { optStr };
