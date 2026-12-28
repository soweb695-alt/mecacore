-- Reprise : une ligne imprimée il y a plus de 2 jours avait déjà quitté « Pièces à préparer » ; elle est notée « Préparé »
-- pour ne pas revenir dans la liste avec la nouvelle règle (seul « Préparé » retire une ligne).
SELECT set_config('app.bypass', 'on', true);
UPDATE "OrdreReparation" SET "preparationStatut" = 'PREPARE', "preparationLe" = "preparationImprimeeLe" WHERE "preparationImprimeeLe" < NOW() - INTERVAL '2 days' AND "preparationStatut" IS NULL;
UPDATE "BonLivraison" SET "preparationStatut" = 'PREPARE', "preparationLe" = "preparationImprimeeLe" WHERE "preparationImprimeeLe" < NOW() - INTERVAL '2 days' AND "preparationStatut" IS NULL;
