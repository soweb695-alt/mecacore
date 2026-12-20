-- Plusieurs propriétaires par véhicule, avec historique des anciens propriétaires.
-- CreateTable
CREATE TABLE "ProprietaireVehicule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehiculeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "depuis" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "jusquAu" TIMESTAMP(3),

    CONSTRAINT "ProprietaireVehicule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProprietaireVehicule_vehiculeId_idx" ON "ProprietaireVehicule"("vehiculeId");

-- CreateIndex
CREATE INDEX "ProprietaireVehicule_clientId_idx" ON "ProprietaireVehicule"("clientId");

-- CreateIndex
CREATE INDEX "ProprietaireVehicule_tenantId_idx" ON "ProprietaireVehicule"("tenantId");

-- AddForeignKey
ALTER TABLE "ProprietaireVehicule" ADD CONSTRAINT "ProprietaireVehicule_vehiculeId_fkey" FOREIGN KEY ("vehiculeId") REFERENCES "Vehicule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProprietaireVehicule" ADD CONSTRAINT "ProprietaireVehicule_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProprietaireVehicule" ADD CONSTRAINT "ProprietaireVehicule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Garage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "ProprietaireVehicule" ALTER COLUMN "tenantId" SET DEFAULT NULLIF(current_setting('app.tenant_id'::text, true), ''::text);
ALTER TABLE "ProprietaireVehicule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProprietaireVehicule" FORCE ROW LEVEL SECURITY;
CREATE POLICY "isolation_garage" ON "ProprietaireVehicule" USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on') WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.bypass', true) = 'on');

-- Propriétaires actuels : le client déjà associé à chaque véhicule (opération de plateforme, tous les garages).
SELECT set_config('app.bypass', 'on', true);
INSERT INTO "ProprietaireVehicule" ("id", "tenantId", "vehiculeId", "clientId", "depuis")
SELECT 'pv_' || v."id", v."tenantId", v."id", v."clientId", v."createdAt" FROM "Vehicule" v WHERE v."clientId" IS NOT NULL;
