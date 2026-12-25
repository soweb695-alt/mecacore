-- Pièce consignée : case et montant de la consigne TTC (facultatif).
ALTER TABLE "Piece" ADD COLUMN "consignee" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Piece" ADD COLUMN "montantConsigneTTC" DECIMAL(10,2);
