-- Pièces à préparer : statut (en cours, préparé) ; pièces à commander : date de réception de chaque pièce.
-- CreateEnum
CREATE TYPE "StatutPreparation" AS ENUM ('EN_COURS', 'PREPARE');

-- AlterTable
ALTER TABLE "BonLivraison" ADD COLUMN     "preparationLe" TIMESTAMP(3),
ADD COLUMN     "preparationStatut" "StatutPreparation";

-- AlterTable
ALTER TABLE "LigneBonCommande" ADD COLUMN     "recueLe" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "OrdreReparation" ADD COLUMN     "preparationLe" TIMESTAMP(3),
ADD COLUMN     "preparationStatut" "StatutPreparation";


-- Pièces déjà entièrement reçues : date de réception reprise de leur commande.
SELECT set_config('app.bypass', 'on', true);
UPDATE "LigneBonCommande" l SET "recueLe" = b."updatedAt" FROM "BonCommande" b WHERE l."bonCommandeId" = b.id AND l."quantiteRecue" >= l.quantite AND l."recueLe" IS NULL;
