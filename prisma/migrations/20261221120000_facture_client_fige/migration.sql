-- Coordonnées du client figées sur chaque facture à son émission.
ALTER TABLE "Facture" ADD COLUMN "clientFige" JSONB;

-- Factures déjà émises : coordonnées actuelles des clients figées dès maintenant (opération de plateforme).
SELECT set_config('app.bypass', 'on', true);
UPDATE "Facture" f SET "clientFige" = jsonb_build_object(
  'nom', CASE WHEN c."type" = 'PRO' AND COALESCE(c."companyName", '') <> '' THEN c."companyName"
              ELSE COALESCE(NULLIF(trim(concat_ws(' ', c."firstName", c."lastName")), ''), NULLIF(c."companyName", ''), 'Client') END,
  'adresse', c."address", 'email', c."email", 'siret', c."siret", 'tvaNumber', c."tvaNumber")
FROM "Client" c WHERE c."id" = f."clientId" AND f."numero" IS NOT NULL AND f."clientFige" IS NULL;
