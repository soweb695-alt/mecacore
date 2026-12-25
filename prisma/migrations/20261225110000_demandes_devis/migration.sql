-- Devis à traiter : demandes notées rapidement avant de faire le devis.
-- CreateTable
CREATE TABLE "DemandeDevis" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "clientId" TEXT,
    "vehiculeId" TEXT,
    "userId" TEXT NOT NULL,
    "devisId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemandeDevis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemandeDevis_devisId_key" ON "DemandeDevis"("devisId");

-- CreateIndex
CREATE INDEX "DemandeDevis_tenantId_devisId_idx" ON "DemandeDevis"("tenantId", "devisId");

-- AddForeignKey
ALTER TABLE "DemandeDevis" ADD CONSTRAINT "DemandeDevis_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDevis" ADD CONSTRAINT "DemandeDevis_vehiculeId_fkey" FOREIGN KEY ("vehiculeId") REFERENCES "Vehicule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDevis" ADD CONSTRAINT "DemandeDevis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDevis" ADD CONSTRAINT "DemandeDevis_devisId_fkey" FOREIGN KEY ("devisId") REFERENCES "Devis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDevis" ADD CONSTRAINT "DemandeDevis_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "DemandeDevis" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);
ALTER TABLE "DemandeDevis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DemandeDevis" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "DemandeDevis" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');
