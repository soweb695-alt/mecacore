-- Rendez-vous rapide : client et véhicule facultatifs (texte libre dans le motif).
-- AlterTable
ALTER TABLE "RendezVous" ALTER COLUMN "clientId" DROP NOT NULL,
ALTER COLUMN "vehiculeId" DROP NOT NULL;

