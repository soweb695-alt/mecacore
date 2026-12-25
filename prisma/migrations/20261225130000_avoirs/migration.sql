-- Avoirs : lignes et quantités choisies sur une facture émise, remboursés ou à déduire (paiement « Avoir »).
-- CreateEnum
CREATE TYPE "RemboursementAvoir" AS ENUM ('REMBOURSE', 'A_DEDUIRE');

-- AlterEnum
ALTER TYPE "ModePaiement" ADD VALUE 'AVOIR';

-- AlterTable
ALTER TABLE "Paiement" ADD COLUMN     "avoirId" TEXT;

-- CreateTable
CREATE TABLE "Avoir" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "factureId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT,
    "dateEmission" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalHT" DECIMAL(10,2) NOT NULL,
    "totalTVA" DECIMAL(10,2) NOT NULL,
    "totalTTC" DECIMAL(10,2) NOT NULL,
    "remboursement" "RemboursementAvoir" NOT NULL,
    "montantUtilise" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "clientFige" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Avoir_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LigneAvoir" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "avoirId" TEXT NOT NULL,
    "ligneFactureId" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "quantite" DECIMAL(10,2) NOT NULL,
    "prixUnitaireHT" DECIMAL(10,2) NOT NULL,
    "prixUnitaireTTC" DECIMAL(10,2),
    "tvaRate" DECIMAL(5,2) NOT NULL,
    "pieceId" TEXT,
    "remiseEnStock" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LigneAvoir_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Avoir_factureId_idx" ON "Avoir"("factureId");

-- CreateIndex
CREATE INDEX "Avoir_clientId_idx" ON "Avoir"("clientId");

-- CreateIndex
CREATE INDEX "Avoir_tenantId_idx" ON "Avoir"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Avoir_tenantId_numero_key" ON "Avoir"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "LigneAvoir_avoirId_idx" ON "LigneAvoir"("avoirId");

-- CreateIndex
CREATE INDEX "LigneAvoir_ligneFactureId_idx" ON "LigneAvoir"("ligneFactureId");

-- CreateIndex
CREATE INDEX "LigneAvoir_tenantId_idx" ON "LigneAvoir"("tenantId");

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_avoirId_fkey" FOREIGN KEY ("avoirId") REFERENCES "Avoir"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Avoir" ADD CONSTRAINT "Avoir_factureId_fkey" FOREIGN KEY ("factureId") REFERENCES "Facture"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Avoir" ADD CONSTRAINT "Avoir_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Avoir" ADD CONSTRAINT "Avoir_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Avoir" ADD CONSTRAINT "Avoir_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneAvoir" ADD CONSTRAINT "LigneAvoir_avoirId_fkey" FOREIGN KEY ("avoirId") REFERENCES "Avoir"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneAvoir" ADD CONSTRAINT "LigneAvoir_ligneFactureId_fkey" FOREIGN KEY ("ligneFactureId") REFERENCES "LigneFacture"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneAvoir" ADD CONSTRAINT "LigneAvoir_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Avoir" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);
ALTER TABLE "Avoir" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Avoir" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "Avoir" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

ALTER TABLE "LigneAvoir" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);
ALTER TABLE "LigneAvoir" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LigneAvoir" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "LigneAvoir" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');
