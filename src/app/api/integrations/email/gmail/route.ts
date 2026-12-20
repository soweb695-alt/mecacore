import { ApiError, route } from "@/lib/api";
import { chiffrer } from "@/lib/chiffrement";
import { db } from "@/lib/db";
import { verifierGmail } from "@/lib/integrations/gmail";
import { garageCourant } from "@/lib/tenant";
import { gmailSchema } from "@/lib/validators/parametres";

/**
 * Compte Gmail du garage pour l'envoi des e-mails (administrateur) : l'adresse et le mot de passe d'application
 * sont d'abord vérifiés auprès de Google, puis enregistrés (mot de passe chiffré, jamais renvoyé au navigateur).
 */
export const PUT = route({ permission: ["update", "parametre"], body: gmailSchema }, async ({ body }) => {
  const verif = await verifierGmail(body.adresse, body.motDePasse);
  if (!verif.ok) throw new ApiError(400, verif.erreur, "GMAIL_REFUSE");
  await db.parametreGarage.update({ where: { tenantId: await garageCourant() }, data: { gmailAdresse: body.adresse, gmailMotDePasse: chiffrer(body.motDePasse.replace(/\s+/g, "")) } });
  return { adresse: body.adresse };
});

/** Retire le compte Gmail : les e-mails repartent par Brevo. */
export const DELETE = route({ permission: ["update", "parametre"] }, async () => {
  await db.parametreGarage.update({ where: { tenantId: await garageCourant() }, data: { gmailAdresse: null, gmailMotDePasse: null } });
  return { ok: true };
});
