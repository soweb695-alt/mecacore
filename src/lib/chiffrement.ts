import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Chiffrement des secrets enregistrés en base (ex. mot de passe d'application Gmail d'un garage) : AES-256-GCM.
 * Clé dérivée de CHIFFREMENT_CLE, sinon de NEXTAUTH_SECRET (déjà présent sur l'hébergeur).
 * ⚠️ Changer ce secret rend illisibles les secrets déjà enregistrés : il faut alors les ressaisir.
 */
function cle(): Buffer {
  const secret = process.env.CHIFFREMENT_CLE?.trim() || process.env.NEXTAUTH_SECRET?.trim();
  if (!secret) throw new Error("CHIFFREMENT_CLE ou NEXTAUTH_SECRET est requise pour chiffrer les secrets");
  return createHash("sha256").update(`mecacore:chiffrement:v1:${secret}`).digest();
}

export function chiffrer(texte: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle(), iv);
  const data = Buffer.concat([c.update(texte, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(":");
}

/** null si la valeur est absente ou illisible (secret de l'application changé, donnée altérée). */
export function dechiffrer(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  const [v, iv, tag, data] = valeur.split(":");
  if (v !== "v1" || !iv || !tag || !data) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", cle(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
