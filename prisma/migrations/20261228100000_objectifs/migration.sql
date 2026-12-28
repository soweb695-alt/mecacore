-- Objectifs de chiffre d'affaires HT par semaine et par mois (Paramètres › Objectifs).
ALTER TABLE "ParametreGarage" ADD COLUMN "objectifSemaineHT" DECIMAL(12,2);
ALTER TABLE "ParametreGarage" ADD COLUMN "objectifMoisHT" DECIMAL(12,2);
