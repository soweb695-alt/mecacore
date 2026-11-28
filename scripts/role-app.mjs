// Rôle PostgreSQL de l'application, SANS contournement de la Row-Level Security (cloisonnement des garages).
// Sur Neon, le rôle propriétaire (neondb_owner) contourne la RLS : l'application en ligne doit donc se connecter
// avec ce rôle dédié (DATABASE_URL), le propriétaire restant réservé aux migrations (DIRECT_URL).
// Créé en SQL (et non dans la console Neon) : il n'hérite pas des privilèges « neon_superuser ».
//   npm run prod:role-app    (base de production, via NEON_DIRECT_URL / NEON_DATABASE_URL de .env)
// Rejouable : nouveau mot de passe à chaque exécution, affiché UNE SEULE FOIS avec la DATABASE_URL à mettre dans Vercel.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import pg from "pg";

const ROLE = "mecacore_app";
const direct = process.env.DIRECT_URL;
const poolee = process.env.APP_POOLED_URL;
if (!direct || !poolee) {
  console.error("DIRECT_URL (propriétaire, sans pooler) et APP_POOLED_URL (URL poolée) sont requises : utilisez npm run prod:role-app.");
  process.exit(1);
}

const motDePasse = randomBytes(24).toString("base64url");
const client = new pg.Client({ connectionString: direct });
await client.connect();
try {
  const { rows } = await client.query("SELECT current_database() AS base, current_user AS proprietaire, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS existe", [ROLE]);
  const { base, proprietaire, existe } = rows[0];
  const mdp = client.escapeLiteral(motDePasse);
  await client.query(existe ? `ALTER ROLE ${ROLE} WITH LOGIN PASSWORD ${mdp} NOSUPERUSER NOBYPASSRLS` : `CREATE ROLE ${ROLE} WITH LOGIN PASSWORD ${mdp} NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`);
  for (const sql of [
    `GRANT CONNECT ON DATABASE ${client.escapeIdentifier(base)} TO ${ROLE}`,
    `GRANT USAGE ON SCHEMA public TO ${ROLE}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${ROLE}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${ROLE}`,
    // Tables et séquences créées plus tard par les migrations (exécutées par le propriétaire).
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${client.escapeIdentifier(proprietaire)} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${ROLE}`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${client.escapeIdentifier(proprietaire)} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${ROLE}`,
  ])
    await client.query(sql);
  const { rows: verif } = await client.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1", [ROLE]);
  const url = new URL(poolee);
  url.username = ROLE;
  url.password = motDePasse;
  console.log(`Rôle ${ROLE} ${existe ? "mis à jour (nouveau mot de passe)" : "créé"} — superutilisateur : ${verif[0].rolsuper ? "oui" : "non"}, contourne la RLS : ${verif[0].rolbypassrls ? "OUI (anormal)" : "non"}.`);
  console.log("\nDATABASE_URL à mettre dans Vercel (Settings → Environment Variables), à noter maintenant :\n");
  console.log(url.toString());
  console.log("\nNe changez PAS DIRECT_URL (migrations). Puis Redeploy.");
} finally {
  await client.end();
}
