-- Envoi des e-mails par le compte Gmail du garage (mot de passe d'application chiffré).
ALTER TABLE "ParametreGarage" ADD COLUMN "gmailAdresse" TEXT;
ALTER TABLE "ParametreGarage" ADD COLUMN "gmailMotDePasse" TEXT;
