import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { E2E } from "./credentials";

/** Base de test propre : comptes, tarifs, pièce de test (exécuté via tsx par global-setup). */
async function main() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:54329/crm_garage_test";
  // Garage des tests de parcours ; contexte garage posé pour toute la session (Row-Level Security).
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, options: "-c app.tenant_id=garage-e2e -c app.bypass=on" }) });
  try {
    const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
    await db.garage.create({ data: { id: "garage-e2e", nom: "Garage E2E", abonnement: "ACTIF" } });
    await db.superAdmin.create({ data: { email: E2E.superAdmin.email, passwordHash: await bcrypt.hash(E2E.superAdmin.password, 12) } });
    const hash = (p: string) => bcrypt.hash(p, 12);
    await db.user.createMany({
      data: [
        { email: E2E.admin.email, passwordHash: await hash(E2E.admin.password), firstName: "Karim", lastName: "Martin", role: "ADMIN" },
        { email: E2E.secretariat.email, passwordHash: await hash(E2E.secretariat.password), firstName: "Nadia", lastName: "Roux", role: "SECRETARIAT" },
        { email: E2E.mecanicien.email, passwordHash: await hash(E2E.mecanicien.password), firstName: "Youssef", lastName: "Amrani", role: "MECANICIEN" },
      ],
    });
    await db.parametreGarage.create({
      data: { nomGarage: "Garage E2E", adresse: "1 rue du Test, 69000 Lyon", telephone: "04 00 00 00 00", email: "e2e@garage.test", siret: "000 000 000 00000", tvaNumber: "FR00000000000", horaires: {} },
    });
    await db.tarif.create({ data: { type: "MO2", libelle: "Main d'œuvre niveau 2", montantHT: 65 } });
    // Modèle de fiche de contrôle par catégories (le même que celui créé par la migration).
    const modele = [
      { libelle: "État des pneus", typeStatuts: "OK_ABIME" as const, points: ["Pneu AV/G", "Pneu AV/D", "Pneu AR/G", "Pneu AR/D"] },
      { libelle: "Contrôle des niveaux", typeStatuts: "OK_NC" as const, points: ["Niveau d'huile", "Niveau d'eau", "Niveau de lave-glace", "Plaquettes de freins", "Carburant"] },
      { libelle: "Éléments du véhicule", typeStatuts: "OK_A_REPARER" as const, points: ["Phare avant", "Antibrouillard", "Clignotant", "Feu de stop", "Feu de recul", "Vitre avant", "Vitre arrière", "Rétroviseur D", "Rétroviseur G", "Gyrophare de recul", "Fanion"] },
      { libelle: "Papiers / accessoires de bord", typeStatuts: "CASE" as const, points: ["Carte grise", "Assurance", "Contrôle technique", "Cric", "Roue de secours", "Boîte à pharmacie", "KIT (extincteur, triangle, gilet)"] },
    ];
    for (const [i, c] of modele.entries()) {
      await db.categorieControle.create({ data: { libelle: c.libelle, typeStatuts: c.typeStatuts, position: i, points: { create: c.points.map((libelle, position) => ({ libelle, position })) } } });
    }
    await db.piece.create({ data: { reference: "E2E-PLAQ", nom: "Plaquettes E2E", prixAchatHT: 28.4, prixVenteHT: 50, prixVenteTTC: 60, stock: 5, seuilAlerte: 2 } });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
