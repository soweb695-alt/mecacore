ALTER TABLE "PhotoOR" ADD COLUMN "data" BYTEA,
ADD COLUMN "mime" TEXT;

ALTER TABLE "OrdreReparation" ADD COLUMN "signatureData" BYTEA;
