import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/session";

// Utilisateur et Super Admin pilotés par le test : on exerce les vraies routes.
let courant: CurrentUser | null = null;
let superAdmin: { id: string; email: string } | null = null;
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => courant, getSuperAdmin: async () => superAdmin }));

import { db } from "@/lib/db";
import { GET as clientsGet } from "@/app/api/clients/route";
import { PATCH as clientPatch } from "@/app/api/clients/[id]/route";
import { DELETE as anonymiser } from "@/app/api/clients/[id]/anonymiser/route";
import { PATCH as vehiculePatch } from "@/app/api/vehicules/[id]/route";
import { GET as stockGet } from "@/app/api/stock/route";
import { DELETE as pieceDelete, PATCH as piecePatch } from "@/app/api/stock/[id]/route";
import { GET as devisGet } from "@/app/api/devis/route";
import { PATCH as devisPatch } from "@/app/api/devis/[id]/route";
import { GET as devisPdf } from "@/app/api/devis/[id]/pdf/route";
import { POST as devisValider } from "@/app/api/devis/[id]/valider/route";
import { DELETE as factureDelete, PATCH as facturePatch } from "@/app/api/factures/[id]/route";
import { GET as facturePdf } from "@/app/api/factures/[id]/pdf/route";
import { POST as paiementPost } from "@/app/api/factures/[id]/paiements/route";
import { POST as annulerFacture } from "@/app/api/factures/[id]/annuler/route";
import { DELETE as tarifDelete } from "@/app/api/tarifs/[id]/route";
import { PATCH as collabPatch } from "@/app/api/collaborateurs/[id]/route";
import { GET as ordrePdf } from "@/app/api/ordres-reparation/[id]/pdf/route";
import { PUT as rdvPut } from "@/app/api/rendez-vous/[id]/route";
import { POST as inscription } from "@/app/api/public/inscription/route";
import { GET as saListe, POST as saCreer } from "@/app/api/super-admin/garages/route";
import { DELETE as saSupprimer, PATCH as saModifier } from "@/app/api/super-admin/garages/[id]/route";
import { creerDevis, validerDevis } from "@/lib/services/devis";
import { creerFactureDepuisDevis } from "@/lib/services/factures";
import { creerGarage as inscrireGarage } from "@/lib/services/garages";
import { avecGarage, sansCloisonnement } from "@/lib/tenant";
import { GARAGE_TEST, creneau, ligne, resetDb, seedBase } from "./helpers";

const req = (url: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${url}`, { method, headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });
const json = async (r: Response) => (await r.json()) as { data?: unknown; error?: { code: string } };

const INSCRIPTION = {
  nomGarage: "Garage B",
  adresse: "2 rue du Garage B, 75000 Paris",
  telephone: "0102030405",
  email: "contact@garage-b.fr",
  siret: "12345678901234",
  tvaNumber: "",
  adminPrenom: "Bruno",
  adminNom: "Bernard",
  adminEmail: "admin@garage-b.fr",
  adminMotDePasse: "Mot-de-passe-B-123",
};

let a: Awaited<ReturnType<typeof seedBase>>;
let garageB: string;
/** Données du garage B (créées dans son contexte). */
let bDonnees: { userId: string; clientId: string; vehiculeId: string; pieceId: string; devisId: string; devisValideId: string; factureId: string; ordreId: string; tarifId: string; rdvId: string };

const adminA = (): CurrentUser => ({ id: a.user.id, tenantId: GARAGE_TEST, role: "ADMIN", email: "sec@test.fr", firstName: "S", lastName: "T" });

beforeEach(async () => {
  await resetDb();
  a = await seedBase(); // garage A = garage des tests
  // Facture du garage A : même numéro attendu dans B (numérotation par garage).
  const { id: devisA } = await creerDevis(a.user.id, { type: "PIECE", clientId: a.client.id, lignes: [ligne(a.p1.id, 1)] });
  await validerDevis(devisA, {});
  await creerFactureDepuisDevis(devisA, a.user.id);

  garageB = (await inscrireGarage(INSCRIPTION, { inscriptionPublique: true })).id;
  bDonnees = await avecGarage(garageB, async () => {
    const user = await db.user.findFirstOrThrow({ where: { email: "admin@garage-b.fr" } });
    const meca = await db.user.create({ data: { email: "meca@garage-b.fr", passwordHash: "x", firstName: "M", lastName: "B", role: "MECANICIEN" } });
    const client = await db.client.create({ data: { type: "PARTICULIER", firstName: "Bea", lastName: "Secret", email: "bea@b.fr" } });
    // Même immatriculation et même référence que dans le garage A : autorisé (unicité par garage).
    const vehicule = await db.vehicule.create({ data: { clientId: client.id, immatriculation: "AB-123-CD", marque: "Renault", modele: "Clio" } });
    const piece = await db.piece.create({ data: { reference: "P1", nom: "Pièce B", prixVenteHT: 10, prixAchatHT: 5, stock: 3, seuilAlerte: 1 } });
    const tarif = await db.tarif.create({ data: { type: "MO1", libelle: "MO B", montantHT: 40 } });
    const { id: devisId } = await creerDevis(user.id, { type: "PIECE", clientId: client.id, lignes: [ligne(piece.id, 1, 10)] });
    const { id: devisValideId } = await creerDevis(user.id, { type: "MECANIQUE", clientId: client.id, vehiculeId: vehicule.id, lignes: [ligne(piece.id, 1, 10)] });
    const { ordre } = await validerDevis(devisValideId, creneau(meca.id));
    const facture = await creerFactureDepuisDevis(devisValideId, user.id);
    const rdv = await db.rendezVous.findFirstOrThrow({ where: { devisId: devisValideId } });
    return { userId: user.id, clientId: client.id, vehiculeId: vehicule.id, pieceId: piece.id, devisId, devisValideId, factureId: facture.id, ordreId: ordre!.id, tarifId: tarif.id, rdvId: rdv.id };
  });
  courant = adminA();
  superAdmin = null;
});

describe("isolation des données entre garages", () => {
  it("chaque garage a sa propre numérotation et ses propres unicités", async () => {
    const fA = await db.facture.findFirstOrThrow({ where: { numero: { not: null } } });
    const fB = await avecGarage(garageB, () => db.facture.findFirstOrThrow({ where: { numero: { not: null } } }));
    expect(fA.numero).toBe(fB.numero); // FAC-AAAA-0001 dans chaque garage
    expect(fA.tenantId).toBe(GARAGE_TEST);
    expect(fB.tenantId).toBe(garageB);
  });

  it("Prisma : le garage A ne lit, ne modifie et ne supprime aucune donnée du garage B", async () => {
    // Lectures (listes, comptages, recherche par identifiant)
    expect(await db.client.count({ where: { id: bDonnees.clientId } })).toBe(0);
    expect(await db.client.findUnique({ where: { id: bDonnees.clientId } })).toBeNull();
    expect(await db.facture.findFirst({ where: { id: bDonnees.factureId } })).toBeNull();
    expect((await db.devis.findMany()).every((d) => d.tenantId === GARAGE_TEST)).toBe(true);
    expect((await db.user.findMany()).some((u) => u.email === "admin@garage-b.fr")).toBe(false);
    // Relations incluses : jamais une ligne de B, même à travers un include.
    const avecClient = await db.vehicule.findMany({ include: { client: true, devis: true } });
    expect(avecClient.every((v) => v.tenantId === GARAGE_TEST && (!v.client || v.client.tenantId === GARAGE_TEST))).toBe(true);
    // Écritures
    expect((await db.client.updateMany({ where: { id: bDonnees.clientId }, data: { lastName: "Pirate" } })).count).toBe(0);
    await expect(db.client.update({ where: { id: bDonnees.clientId }, data: { lastName: "Pirate" } })).rejects.toMatchObject({ code: "P2025" });
    await expect(db.piece.delete({ where: { id: bDonnees.pieceId } })).rejects.toMatchObject({ code: "P2025" });
    expect((await db.facture.deleteMany({ where: { id: bDonnees.factureId } })).count).toBe(0);
    // Rien n'a bougé chez B
    const b = await avecGarage(garageB, () => db.client.findUniqueOrThrow({ where: { id: bDonnees.clientId } }));
    expect(b.lastName).toBe("Secret");
  });

  it("PostgreSQL (Row-Level Security) : même en SQL direct, sans le filtre de l'application", async () => {
    // SQL brut : seul le cloisonnement de la base s'applique.
    expect(await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Client" WHERE id = ${bDonnees.clientId}`).toEqual([{ n: BigInt(0) }]);
    expect(await db.$executeRaw`UPDATE "Piece" SET stock = 999 WHERE id = ${bDonnees.pieceId}`).toBe(0);
    expect(await db.$executeRaw`DELETE FROM "Facture" WHERE id = ${bDonnees.factureId}`).toBe(0);
    // Insertion d'une ligne au nom de B depuis A : refusée par la politique (WITH CHECK).
    await expect(db.$executeRaw`INSERT INTO "Tarif" (id, "tenantId", type, libelle, "montantHT", "updatedAt") VALUES ('pirate', ${garageB}, 'MO1', 'pirate', 1, NOW())`).rejects.toThrow();
    // Sans aucun contexte garage : aucune ligne visible.
    expect(await sansCloisonnement(() => db.client.count())).toBeGreaterThan(0); // (plateforme : tout voir)
    const { definirGarageParDefautPourTests } = await import("@/lib/tenant");
    definirGarageParDefautPourTests(null);
    try {
      expect(await db.client.count()).toBe(0);
      expect(await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Facture"`).toEqual([{ n: BigInt(0) }]);
    } finally {
      definirGarageParDefautPourTests(GARAGE_TEST);
    }
    expect(await avecGarage(garageB, () => db.piece.findUniqueOrThrow({ where: { id: bDonnees.pieceId } }))).toMatchObject({ stock: 2 });
  });

  it("API : chaque adresse avec l'identifiant d'un autre garage répond « introuvable » et ne modifie rien", async () => {
    const appels: [string, Response][] = [
      ["client PATCH", await clientPatch(req(`/api/clients/${bDonnees.clientId}`, "PATCH", { type: "PARTICULIER", lastName: "Pirate" }), ctx({ id: bDonnees.clientId }))],
      ["client anonymiser", await anonymiser(req(`/api/clients/${bDonnees.clientId}/anonymiser`, "DELETE"), ctx({ id: bDonnees.clientId }))],
      ["véhicule PATCH", await vehiculePatch(req(`/api/vehicules/${bDonnees.vehiculeId}`, "PATCH", { immatriculation: "ZZ-999-ZZ", marque: "X", modele: "Y" }), ctx({ id: bDonnees.vehiculeId }))],
      ["pièce PATCH", await piecePatch(req(`/api/stock/${bDonnees.pieceId}`, "PATCH", { stock: 999 }), ctx({ id: bDonnees.pieceId }))],
      ["pièce DELETE", await pieceDelete(req(`/api/stock/${bDonnees.pieceId}`, "DELETE"), ctx({ id: bDonnees.pieceId }))],
      ["devis PATCH", await devisPatch(req(`/api/devis/${bDonnees.devisId}`, "PATCH", { type: "PIECE", clientId: bDonnees.clientId, lignes: [ligne(bDonnees.pieceId, 1)] }), ctx({ id: bDonnees.devisId }))],
      ["devis PDF", await devisPdf(req(`/api/devis/${bDonnees.devisId}/pdf`), ctx({ id: bDonnees.devisId }))],
      ["devis valider", await devisValider(req(`/api/devis/${bDonnees.devisId}/valider`, "POST", {}), ctx({ id: bDonnees.devisId }))],
      ["facture PDF", await facturePdf(req(`/api/factures/${bDonnees.factureId}/pdf`), ctx({ id: bDonnees.factureId }))],
      ["facture PATCH", await facturePatch(req(`/api/factures/${bDonnees.factureId}`, "PATCH", { modePaiement: "CB" }), ctx({ id: bDonnees.factureId }))],
      ["facture DELETE", await factureDelete(req(`/api/factures/${bDonnees.factureId}`, "DELETE"), ctx({ id: bDonnees.factureId }))],
      ["facture paiement", await paiementPost(req(`/api/factures/${bDonnees.factureId}/paiements`, "POST", { montant: 1, mode: "CB" }), ctx({ id: bDonnees.factureId }))],
      ["facture annuler", await annulerFacture(req(`/api/factures/${bDonnees.factureId}/annuler`, "POST"), ctx({ id: bDonnees.factureId }))],
      ["tarif DELETE", await tarifDelete(req(`/api/tarifs/${bDonnees.tarifId}`, "DELETE"), ctx({ id: bDonnees.tarifId }))],
      ["collaborateur PATCH", await collabPatch(req(`/api/collaborateurs/${bDonnees.userId}`, "PATCH", { firstName: "X", lastName: "Y", role: "MECANICIEN", isActive: false }), ctx({ id: bDonnees.userId }))],
      ["OR PDF", await ordrePdf(req(`/api/ordres-reparation/${bDonnees.ordreId}/pdf`), ctx({ id: bDonnees.ordreId }))],
      ["RDV PUT", await rdvPut(req(`/api/rendez-vous/${bDonnees.rdvId}`, "PUT", { clientId: bDonnees.clientId, vehiculeId: bDonnees.vehiculeId, userId: bDonnees.userId, debut: "2027-01-01T09:00", fin: "2027-01-01T10:00" }), ctx({ id: bDonnees.rdvId }))],
    ];
    for (const [nom, r] of appels) {
      expect([400, 403, 404, 409], `${nom} → ${r.status}`).toContain(r.status);
      expect(r.status, nom).not.toBe(200);
    }
    // Listes : rien du garage B
    const clients = (await json(await clientsGet(req("/api/clients"), ctx()))).data as { items: { id: string }[] };
    expect(clients.items.some((c) => c.id === bDonnees.clientId)).toBe(false);
    const pieces = (await json(await stockGet(req("/api/stock?q=P1"), ctx()))).data as { items: { id: string }[] };
    expect(pieces.items.map((p) => p.id)).toEqual([a.p1.id]);
    const devis = (await json(await devisGet(req("/api/devis"), ctx()))).data as { id: string }[];
    expect(devis.length).toBeGreaterThan(0);
    expect(devis.some((d) => d.id === bDonnees.devisId)).toBe(false);
    // Le garage B est intact
    await avecGarage(garageB, async () => {
      expect(await db.client.findUniqueOrThrow({ where: { id: bDonnees.clientId } })).toMatchObject({ lastName: "Secret", anonymiseLe: null });
      expect(await db.piece.findUniqueOrThrow({ where: { id: bDonnees.pieceId } })).toMatchObject({ isActive: true });
      expect(await db.facture.findUniqueOrThrow({ where: { id: bDonnees.factureId } })).toMatchObject({ statut: "EMISE", montantPaye: expect.anything() });
      expect(await db.tarif.count({ where: { id: bDonnees.tarifId } })).toBe(1);
      expect(await db.user.findUniqueOrThrow({ where: { id: bDonnees.userId } })).toMatchObject({ isActive: true, firstName: "Bruno" });
    });
  });
});

describe("inscription d'un garage", () => {
  it("crée le garage avec ses réglages par défaut (sans tarifs, clients ni stock) et son administrateur", async () => {
    const r = await inscription(req("/api/public/inscription", "POST", { ...INSCRIPTION, nomGarage: "Garage C", adminEmail: "admin@garage-c.fr" }, { "x-forwarded-for": "10.0.0.1" }));
    expect(r.status).toBe(200);
    const c = await sansCloisonnement(() => db.garage.findFirstOrThrow({ where: { nom: "Garage C" } }));
    expect(c).toMatchObject({ statut: "ACTIF", abonnement: "ESSAI", inscriptionPublique: true });
    await avecGarage(c.id, async () => {
      expect(await db.user.findMany({ select: { email: true, role: true } })).toEqual([{ email: "admin@garage-c.fr", role: "ADMIN" }]);
      expect(await db.categoriePiece.count()).toBe(6);
      expect(await db.categorieControle.count()).toBe(4);
      expect(await db.pointControle.count()).toBeGreaterThan(20);
      expect(await db.tarif.count()).toBe(0);
      expect(await db.client.count()).toBe(0);
      expect(await db.piece.count()).toBe(0);
      expect(await db.parametreGarage.findFirstOrThrow()).toMatchObject({ nomGarage: "Garage C", siret: "12345678901234" });
    });
  });

  it("refuse un e-mail déjà utilisé (1 e-mail = 1 garage) et limite les inscriptions par poste", async () => {
    const r = await inscription(req("/api/public/inscription", "POST", { ...INSCRIPTION, nomGarage: "Doublon" }, { "x-forwarded-for": "10.0.0.2" }));
    expect(r.status).toBe(409);
    expect(await sansCloisonnement(() => db.garage.count({ where: { nom: "Doublon" } }))).toBe(0);
    const statuts: number[] = [];
    for (let i = 0; i < 4; i++) statuts.push((await inscription(req("/api/public/inscription", "POST", { ...INSCRIPTION, nomGarage: `G${i}`, adminEmail: `x${i}@g.fr` }, { "x-forwarded-for": "10.0.0.3" }))).status);
    expect(statuts).toEqual([200, 200, 200, 429]);
  });
});

describe("Super Admin", () => {
  it("réservé au compte Super Admin : un administrateur de garage est refusé", async () => {
    expect((await saListe(req("/api/super-admin/garages"), ctx())).status).toBe(403);
    expect((await saModifier(req(`/api/super-admin/garages/${garageB}`, "PATCH", { statut: "SUSPENDU" }), ctx({ id: garageB }))).status).toBe(403);
  });

  it("liste les garages, suspend, gère l'abonnement, crée un garage", async () => {
    superAdmin = { id: "sa", email: "sa@plateforme.fr" };
    const liste = (await json(await saListe(req("/api/super-admin/garages"), ctx()))).data as { id: string; nom: string; utilisateurs: number; factures: number }[];
    expect(liste.map((g) => g.nom).sort()).toEqual(["Garage B", "Garage Test"]);
    expect(liste.find((g) => g.id === garageB)).toMatchObject({ utilisateurs: 2, factures: 1 });
    expect((await saModifier(req(`/api/super-admin/garages/${garageB}`, "PATCH", { statut: "SUSPENDU", abonnement: "ACTIF", finEssai: "2027-01-31" }), ctx({ id: garageB }))).status).toBe(200);
    expect(await sansCloisonnement(() => db.garage.findUniqueOrThrow({ where: { id: garageB } }))).toMatchObject({ statut: "SUSPENDU", abonnement: "ACTIF" });
    expect((await saCreer(req("/api/super-admin/garages", "POST", { ...INSCRIPTION, nomGarage: "Garage D", adminEmail: "admin@garage-d.fr" }), ctx())).status).toBe(200);
    expect(await sansCloisonnement(() => db.garage.findFirstOrThrow({ where: { nom: "Garage D" } }))).toMatchObject({ inscriptionPublique: false });
  });

  it("supprime un garage et toutes ses données après confirmation par son nom, sans toucher aux autres", async () => {
    superAdmin = { id: "sa", email: "sa@plateforme.fr" };
    expect((await saSupprimer(req(`/api/super-admin/garages/${garageB}`, "DELETE", { confirmationNom: "Garage" }), ctx({ id: garageB }))).status).toBe(400);
    const r = await saSupprimer(req(`/api/super-admin/garages/${garageB}`, "DELETE", { confirmationNom: "Garage B" }), ctx({ id: garageB }));
    expect(r.status).toBe(200);
    const restes = await sansCloisonnement(async () => {
      const tables = await db.$queryRaw<{ t: string }[]>`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'tenantId'`;
      let n = 0;
      for (const { t } of tables) n += Number((await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*)::bigint AS n FROM "${t}" WHERE "tenantId" = $1`, garageB))[0].n);
      return n;
    });
    expect(restes).toBe(0);
    expect(await sansCloisonnement(() => db.garage.count({ where: { id: garageB } }))).toBe(0);
    // Garage A intact
    expect(await db.facture.count()).toBe(1);
    expect(await db.client.count()).toBe(1);
  });
});
