-- Pièces à commander : chaque pièce peut être passée « Commandée » avec sa date de livraison prévue.
ALTER TABLE "LigneBonCommande" ADD COLUMN "commandeeLe" TIMESTAMP(3);
ALTER TABLE "LigneBonCommande" ADD COLUMN "livraisonPrevue" DATE;
