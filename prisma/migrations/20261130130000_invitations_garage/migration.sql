-- CreateTable
CREATE TABLE "InvitationGarage" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nomGarage" TEXT NOT NULL,
    "jetonHash" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "envoyeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "utiliseLe" TIMESTAMP(3),
    "annuleLe" TIMESTAMP(3),
    "garageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvitationGarage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvitationGarage_jetonHash_key" ON "InvitationGarage"("jetonHash");

-- CreateIndex
CREATE INDEX "InvitationGarage_email_idx" ON "InvitationGarage"("email");


-- Table de la plateforme : accessible seulement aux traitements sans cloisonnement (Super Admin, inscription).
ALTER TABLE "InvitationGarage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InvitationGarage" FORCE ROW LEVEL SECURITY;
CREATE POLICY "super_admin_seulement" ON "InvitationGarage" USING (current_setting('app.bypass', true) = 'on') WITH CHECK (current_setting('app.bypass', true) = 'on');
