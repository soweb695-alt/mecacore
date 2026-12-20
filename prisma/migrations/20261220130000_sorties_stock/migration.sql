-- Sorties de stock pour le garage (consommables), non facturées.
-- CreateTable
CREATE TABLE "SortieStock" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "pieceId" TEXT NOT NULL,
    "quantite" INTEGER NOT NULL,
    "motif" TEXT,
    "ordreId" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SortieStock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SortieStock_tenantId_createdAt_idx" ON "SortieStock"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "SortieStock_pieceId_idx" ON "SortieStock"("pieceId");

-- AddForeignKey
ALTER TABLE "SortieStock" ADD CONSTRAINT "SortieStock_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SortieStock" ADD CONSTRAINT "SortieStock_ordreId_fkey" FOREIGN KEY ("ordreId") REFERENCES "OrdreReparation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SortieStock" ADD CONSTRAINT "SortieStock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SortieStock" ADD CONSTRAINT "SortieStock_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Garage de la requête par défaut (comme les autres tables des garages) et cloisonnement PostgreSQL.
ALTER TABLE "SortieStock" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);
ALTER TABLE "SortieStock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SortieStock" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "SortieStock" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');
