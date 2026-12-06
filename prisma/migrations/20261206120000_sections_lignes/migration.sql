-- Sections des devis et factures (titre libre, regroupement des lignes consécutives avec un total par section).
ALTER TABLE "LigneDevis" ADD COLUMN "section" TEXT;
ALTER TABLE "LigneFacture" ADD COLUMN "section" TEXT;
