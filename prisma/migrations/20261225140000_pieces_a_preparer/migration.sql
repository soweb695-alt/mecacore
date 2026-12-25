-- Pièces à préparer : date d'impression de l'OR (mécanique) ou du BL (vente de pièces).
ALTER TABLE "OrdreReparation" ADD COLUMN "preparationImprimeeLe" TIMESTAMP(3);
ALTER TABLE "BonLivraison" ADD COLUMN "preparationImprimeeLe" TIMESTAMP(3);
