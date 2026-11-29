// Compte Super Admin de la plateforme (rattaché à aucun garage) : création ou nouveau mot de passe.
//   npm run super-admin -- vous@exemple.fr               (base locale)
//   npm run prod:super-admin -- vous@exemple.fr          (production Neon)
// Le mot de passe est généré, affiché UNE SEULE FOIS dans le terminal, jamais écrit sur disque.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const email = (process.argv[2] ?? process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage : npm run super-admin -- votre@email.fr");
  process.exit(1);
}

// Traitement de plateforme : hors cloisonnement des garages (Row-Level Security, voir la migration multi_garages).
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL, options: "-c app.bypass=on" }) });

async function main() {
  const motDePasse = randomBytes(15).toString("base64url");
  const passwordHash = await bcrypt.hash(motDePasse, 12);
  const existant = await db.superAdmin.findUnique({ where: { email } });
  await db.superAdmin.upsert({ where: { email }, update: { passwordHash }, create: { email, passwordHash } });
  console.log(`${existant ? "Nouveau mot de passe du" : "Compte"} Super Admin ${existant ? "" : "créé "}: ${email}`);
  console.log(`Mot de passe (à noter maintenant, il ne sera plus affiché) : ${motDePasse}`);
  console.log("Connexion : /super-admin/login");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
