-- Multi-garages (SaaS) : table Garage, champ tenantId sur toutes les tables, unicités par garage, Row-Level Security.

-- Les données existantes sont rattachées au garage n°1 (« garage-principal »).



-- CreateEnum
CREATE TYPE "StatutGarage" AS ENUM ('ACTIF', 'SUSPENDU');

-- CreateEnum
CREATE TYPE "StatutAbonnement" AS ENUM ('ESSAI', 'ACTIF', 'SUSPENDU');

-- CreateTable
CREATE TABLE "Garage" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "statut" "StatutGarage" NOT NULL DEFAULT 'ACTIF',
    "abonnement" "StatutAbonnement" NOT NULL DEFAULT 'ESSAI',
    "finEssai" TIMESTAMP(3),
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "inscriptionPublique" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Garage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuperAdmin" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuperAdmin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Garage_stripeCustomerId_key" ON "Garage"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "Garage_stripeSubscriptionId_key" ON "Garage"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "Garage_statut_idx" ON "Garage"("statut");

-- CreateIndex
CREATE UNIQUE INDEX "SuperAdmin_email_key" ON "SuperAdmin"("email");

-- Garage n°1 : le garage existant. Toutes les données déjà présentes (y compris les catégories par défaut
-- créées par les migrations précédentes) lui sont rattachées.
INSERT INTO "Garage" ("id", "nom", "statut", "abonnement", "createdAt", "updatedAt")
SELECT 'garage-principal', COALESCE((SELECT "nomGarage" FROM "ParametreGarage" ORDER BY "id" LIMIT 1), 'Garage principal'), 'ACTIF', 'ACTIF', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "BonCommande" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "BonLivraison" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Campagne" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "CategorieControle" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "CategoriePiece" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Compteur" DROP CONSTRAINT "Compteur_pkey",
ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal',
ADD CONSTRAINT "Compteur_pkey" PRIMARY KEY ("tenantId", "type", "annee");

-- AlterTable
ALTER TABLE "Devis" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Facture" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "FicheControle" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "LigneBonCommande" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "LigneBonLivraison" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "LigneDevis" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "LigneFacture" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "MessageLog" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "OrdreReparation" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Paiement" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
CREATE SEQUENCE parametregarage_id_seq;
ALTER TABLE "ParametreGarage" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal',
ALTER COLUMN "id" SET DEFAULT nextval('parametregarage_id_seq');
ALTER SEQUENCE parametregarage_id_seq OWNED BY "ParametreGarage"."id";

-- AlterTable
ALTER TABLE "PhotoOR" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Piece" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "PieceImage" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "PointControle" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "PointFiche" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Pointage" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "RelanceFacture" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "RendezVous" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "RetourPiece" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "TacheOR" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Tarif" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "TarifPiece" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- AlterTable
ALTER TABLE "Vehicule" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT 'garage-principal';

-- DropIndex
DROP INDEX "BonCommande_numero_key";

-- DropIndex
DROP INDEX "BonLivraison_numero_key";

-- DropIndex
DROP INDEX "CategoriePiece_libelle_key";

-- DropIndex
DROP INDEX "Client_refExterne_key";

-- DropIndex
DROP INDEX "Devis_numero_key";

-- DropIndex
DROP INDEX "Facture_numero_key";

-- DropIndex
DROP INDEX "OrdreReparation_numero_key";

-- DropIndex
DROP INDEX "Piece_reference_key";

-- DropIndex
DROP INDEX "RetourPiece_numero_key";

-- DropIndex
DROP INDEX "Vehicule_immatriculation_key";

-- CreateIndex
CREATE INDEX "BonCommande_tenantId_idx" ON "BonCommande"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "BonCommande_tenantId_numero_key" ON "BonCommande"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "BonLivraison_tenantId_idx" ON "BonLivraison"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "BonLivraison_tenantId_numero_key" ON "BonLivraison"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "Campagne_tenantId_idx" ON "Campagne"("tenantId");

-- CreateIndex
CREATE INDEX "CategorieControle_tenantId_idx" ON "CategorieControle"("tenantId");

-- CreateIndex
CREATE INDEX "CategoriePiece_tenantId_idx" ON "CategoriePiece"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "CategoriePiece_tenantId_libelle_key" ON "CategoriePiece"("tenantId", "libelle");

-- CreateIndex
CREATE INDEX "Client_tenantId_idx" ON "Client"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Client_tenantId_refExterne_key" ON "Client"("tenantId", "refExterne");

-- CreateIndex
CREATE INDEX "Compteur_tenantId_idx" ON "Compteur"("tenantId");

-- CreateIndex
CREATE INDEX "Devis_tenantId_idx" ON "Devis"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Devis_tenantId_numero_key" ON "Devis"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "Facture_tenantId_idx" ON "Facture"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Facture_tenantId_numero_key" ON "Facture"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "FicheControle_tenantId_idx" ON "FicheControle"("tenantId");

-- CreateIndex
CREATE INDEX "LigneBonCommande_tenantId_idx" ON "LigneBonCommande"("tenantId");

-- CreateIndex
CREATE INDEX "LigneBonLivraison_tenantId_idx" ON "LigneBonLivraison"("tenantId");

-- CreateIndex
CREATE INDEX "LigneDevis_tenantId_idx" ON "LigneDevis"("tenantId");

-- CreateIndex
CREATE INDEX "LigneFacture_tenantId_idx" ON "LigneFacture"("tenantId");

-- CreateIndex
CREATE INDEX "MessageLog_tenantId_idx" ON "MessageLog"("tenantId");

-- CreateIndex
CREATE INDEX "OrdreReparation_tenantId_idx" ON "OrdreReparation"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "OrdreReparation_tenantId_numero_key" ON "OrdreReparation"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "Paiement_tenantId_idx" ON "Paiement"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ParametreGarage_tenantId_key" ON "ParametreGarage"("tenantId");

-- CreateIndex
CREATE INDEX "PhotoOR_tenantId_idx" ON "PhotoOR"("tenantId");

-- CreateIndex
CREATE INDEX "Piece_tenantId_idx" ON "Piece"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Piece_tenantId_reference_key" ON "Piece"("tenantId", "reference");

-- CreateIndex
CREATE INDEX "PieceImage_tenantId_idx" ON "PieceImage"("tenantId");

-- CreateIndex
CREATE INDEX "PointControle_tenantId_idx" ON "PointControle"("tenantId");

-- CreateIndex
CREATE INDEX "PointFiche_tenantId_idx" ON "PointFiche"("tenantId");

-- CreateIndex
CREATE INDEX "Pointage_tenantId_idx" ON "Pointage"("tenantId");

-- CreateIndex
CREATE INDEX "RelanceFacture_tenantId_idx" ON "RelanceFacture"("tenantId");

-- CreateIndex
CREATE INDEX "RendezVous_tenantId_idx" ON "RendezVous"("tenantId");

-- CreateIndex
CREATE INDEX "RetourPiece_tenantId_idx" ON "RetourPiece"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "RetourPiece_tenantId_numero_key" ON "RetourPiece"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "TacheOR_tenantId_idx" ON "TacheOR"("tenantId");

-- CreateIndex
CREATE INDEX "Tarif_tenantId_idx" ON "Tarif"("tenantId");

-- CreateIndex
CREATE INDEX "TarifPiece_tenantId_idx" ON "TarifPiece"("tenantId");

-- CreateIndex
CREATE INDEX "User_tenantId_idx" ON "User"("tenantId");

-- CreateIndex
CREATE INDEX "Vehicule_tenantId_idx" ON "Vehicule"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicule_tenantId_immatriculation_key" ON "Vehicule"("tenantId", "immatriculation");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicule" ADD CONSTRAINT "Vehicule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Piece" ADD CONSTRAINT "Piece_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceImage" ADD CONSTRAINT "PieceImage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devis" ADD CONSTRAINT "Devis_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneDevis" ADD CONSTRAINT "LigneDevis_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdreReparation" ADD CONSTRAINT "OrdreReparation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TacheOR" ADD CONSTRAINT "TacheOR_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotoOR" ADD CONSTRAINT "PhotoOR_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pointage" ADD CONSTRAINT "Pointage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BonCommande" ADD CONSTRAINT "BonCommande_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneBonCommande" ADD CONSTRAINT "LigneBonCommande_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BonLivraison" ADD CONSTRAINT "BonLivraison_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneBonLivraison" ADD CONSTRAINT "LigneBonLivraison_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Facture" ADD CONSTRAINT "Facture_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneFacture" ADD CONSTRAINT "LigneFacture_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RendezVous" ADD CONSTRAINT "RendezVous_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tarif" ADD CONSTRAINT "Tarif_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TarifPiece" ADD CONSTRAINT "TarifPiece_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RelanceFacture" ADD CONSTRAINT "RelanceFacture_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageLog" ADD CONSTRAINT "MessageLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campagne" ADD CONSTRAINT "Campagne_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParametreGarage" ADD CONSTRAINT "ParametreGarage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Compteur" ADD CONSTRAINT "Compteur_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategorieControle" ADD CONSTRAINT "CategorieControle_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointControle" ADD CONSTRAINT "PointControle_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FicheControle" ADD CONSTRAINT "FicheControle_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointFiche" ADD CONSTRAINT "PointFiche_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetourPiece" ADD CONSTRAINT "RetourPiece_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoriePiece" ADD CONSTRAINT "CategoriePiece_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Nouvelles lignes : garage du contexte de la requête (app.tenant_id), jamais une valeur fixe.

ALTER TABLE "BonCommande" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "BonLivraison" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Campagne" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "CategorieControle" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "CategoriePiece" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Client" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Compteur" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Devis" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Facture" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "FicheControle" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "LigneBonCommande" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "LigneBonLivraison" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "LigneDevis" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "LigneFacture" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "MessageLog" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "OrdreReparation" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Paiement" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "ParametreGarage" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "PhotoOR" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Piece" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "PieceImage" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "PointControle" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "PointFiche" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Pointage" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "RelanceFacture" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "RendezVous" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "RetourPiece" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "TacheOR" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Tarif" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "TarifPiece" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "User" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);

ALTER TABLE "Vehicule" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);


-- Les identifiants de ParametreGarage continuent après la ligne existante.
SELECT setval('parametregarage_id_seq', GREATEST(COALESCE((SELECT MAX("id") FROM "ParametreGarage"), 0), 1), (SELECT COUNT(*) > 0 FROM "ParametreGarage"));

-- Row-Level Security : PostgreSQL ne laisse lire / écrire que les lignes du garage de la requête
-- (app.tenant_id), sauf contexte explicite « bypass » (connexion, inscription, Super Admin, tâches planifiées).
-- FORCE : s'applique aussi au propriétaire des tables (le rôle de l'application).

ALTER TABLE "BonCommande" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BonCommande" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "BonCommande" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "BonLivraison" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BonLivraison" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "BonLivraison" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Campagne" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Campagne" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Campagne" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "CategorieControle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CategorieControle" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "CategorieControle" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "CategoriePiece" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CategoriePiece" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "CategoriePiece" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Client" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Client" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Client" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Compteur" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Compteur" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Compteur" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Devis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Devis" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Devis" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Facture" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Facture" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Facture" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "FicheControle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FicheControle" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "FicheControle" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "LigneBonCommande" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LigneBonCommande" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "LigneBonCommande" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "LigneBonLivraison" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LigneBonLivraison" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "LigneBonLivraison" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "LigneDevis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LigneDevis" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "LigneDevis" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "LigneFacture" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LigneFacture" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "LigneFacture" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "MessageLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MessageLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "MessageLog" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "OrdreReparation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrdreReparation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "OrdreReparation" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Paiement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Paiement" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Paiement" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "ParametreGarage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ParametreGarage" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "ParametreGarage" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "PhotoOR" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PhotoOR" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "PhotoOR" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Piece" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Piece" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Piece" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "PieceImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PieceImage" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "PieceImage" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "PointControle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PointControle" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "PointControle" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "PointFiche" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PointFiche" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "PointFiche" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Pointage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Pointage" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Pointage" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "RelanceFacture" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RelanceFacture" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "RelanceFacture" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "RendezVous" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RendezVous" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "RendezVous" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "RetourPiece" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RetourPiece" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "RetourPiece" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "TacheOR" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TacheOR" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "TacheOR" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Tarif" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tarif" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Tarif" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "TarifPiece" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TarifPiece" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "TarifPiece" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "User" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Vehicule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Vehicule" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Vehicule" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "Garage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Garage" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Garage" USING ("id" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("id" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "SuperAdmin" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SuperAdmin" FORCE ROW LEVEL SECURITY;
CREATE POLICY "super_admin_seulement" ON "SuperAdmin" USING (current_setting('app.bypass', true) = 'on') WITH CHECK (current_setting('app.bypass', true) = 'on');
