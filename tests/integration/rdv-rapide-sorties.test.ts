import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/session";

let courant: CurrentUser | null = null;
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => courant }));

import { db } from "@/lib/db";
import { POST as rdvPost } from "@/app/api/rendez-vous/route";
import { PUT as rdvPut } from "@/app/api/rendez-vous/[id]/route";
import { POST as clientPost } from "@/app/api/clients/route";
import { GET as sortiesGet, POST as sortiePost } from "@/app/api/sorties/route";
import { GET as sortiesPieces } from "@/app/api/sorties/pieces/route";
import { CAMPAGNES_DEFAUT } from "@/lib/garage-defauts";
import { rappelsAEnvoyer } from "@/lib/services/rappels";
import { creerDevis, validerDevis } from "@/lib/services/devis";
import { ajouterJoursStr, jourParis } from "@/lib/time";
import { creneau, ligne, resetDb, seedBase, GARAGE_TEST } from "./helpers";

let b: Awaited<ReturnType<typeof seedBase>>;
const req = (url: string, method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost${url}`, { method, headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });
const json = async (r: Response) => (await r.json()) as { data?: never; error?: { code: string; message: string } };
const sec = (): CurrentUser => ({ id: b.user.id, tenantId: GARAGE_TEST, role: "SECRETARIAT", email: "s@t.fr", firstName: "S", lastName: "T" });
const meca = (): CurrentUser => ({ id: b.meca.id, tenantId: GARAGE_TEST, role: "MECANICIEN", email: "m@t.fr", firstName: "M", lastName: "T" });

beforeEach(async () => {
  await resetDb();
  b = await seedBase();
  courant = sec();
});

describe("rendez-vous rapide", () => {
  it("texte libre seul accepté ; ni client ni texte refusé ; véhicule sans client refusé ; client sans véhicule accepté", async () => {
    const base = { userId: b.meca.id, debut: "2026-12-21T09:00", fin: "2026-12-21T10:00" };
    expect((await rdvPost(req("/api/rendez-vous", "POST", { ...base, motif: "M. Dupont, Clio, freins" }), ctx())).status).toBe(200);
    expect((await rdvPost(req("/api/rendez-vous", "POST", { ...base, debut: "2026-12-21T11:00", fin: "2026-12-21T12:00" }), ctx())).status).toBe(400);
    expect((await rdvPost(req("/api/rendez-vous", "POST", { ...base, debut: "2026-12-21T11:00", fin: "2026-12-21T12:00", motif: "x", vehiculeId: b.vehicule.id }), ctx())).status).toBe(400);
    const r = await rdvPost(req("/api/rendez-vous", "POST", { ...base, debut: "2026-12-21T14:00", fin: "2026-12-21T15:00", clientId: b.client.id }), ctx());
    expect(r.status).toBe(200);
    const rapide = await db.rendezVous.findFirstOrThrow({ where: { motif: "M. Dupont, Clio, freins" } });
    expect(rapide).toMatchObject({ clientId: null, vehiculeId: null });
    // Client et véhicule rattachés plus tard.
    const m = await rdvPut(req(`/api/rendez-vous/${rapide.id}`, "PUT", { ...base, motif: rapide.motif, clientId: b.client.id, vehiculeId: b.vehicule.id }), ctx({ id: rapide.id }));
    expect(m.status).toBe(200);
    expect(await db.rendezVous.findUniqueOrThrow({ where: { id: rapide.id } })).toMatchObject({ clientId: b.client.id, vehiculeId: b.vehicule.id });
  });

  it("pas de rappel pour un rendez-vous sans client", async () => {
    await db.campagne.createMany({ data: CAMPAGNES_DEFAUT });
    // Demain à Paris (et non en UTC : autour de minuit, les deux diffèrent).
    const demain = ajouterJoursStr(jourParis(), 1);
    await rdvPost(req("/api/rendez-vous", "POST", { userId: b.meca.id, debut: `${demain}T09:00`, fin: `${demain}T10:00`, motif: "Sans client" }), ctx());
    await rdvPost(req("/api/rendez-vous", "POST", { userId: b.meca.id, debut: `${demain}T11:00`, fin: `${demain}T12:00`, clientId: b.client.id }), ctx());
    const rappels = await rappelsAEnvoyer();
    expect(rappels).toHaveLength(1);
    expect(rappels[0]).toMatchObject({ vehicule: "" });
  });

  it("nouveau client par le formulaire court (nom, téléphone, e-mail facultatif)", async () => {
    const r = await clientPost(req("/api/clients", "POST", { type: "PARTICULIER", firstName: "Jean", lastName: "Martin", phone: "06 12 34 56 78", email: "", siret: "", tvaNumber: "", address: "", paymentTerms: 30, creditLimit: 0, discountRate: 0, marketingOptIn: false }), ctx());
    expect(r.status).toBe(200);
    expect(await db.client.findFirstOrThrow({ where: { lastName: "Martin" } })).toMatchObject({ phone: "06 12 34 56 78", email: null });
  });
});

describe("sorties pour le garage", () => {
  it("l'atelier sort une pièce : stock en négatif autorisé avec alerte, pièce ajoutée aux Pièces à commander", async () => {
    courant = meca();
    // p2 : stock 5, seuil 2.
    const r = await json(await sortiePost(req("/api/sorties", "POST", { pieceId: b.p2.id, quantite: 7, motif: "Nettoyage" }), ctx()));
    expect(r.data).toMatchObject({ stock: -2, negatif: true, sousSeuil: true });
    expect((r.data as unknown as { commandes: string[] }).commandes).toHaveLength(1);
    expect((await db.piece.findUniqueOrThrow({ where: { id: b.p2.id } })).stock).toBe(-2);
    const bc = await db.bonCommande.findFirstOrThrow({ include: { lignes: true } });
    expect(bc).toMatchObject({ automatique: true });
    expect(bc.lignes[0].pieceId).toBe(b.p2.id);
    expect(await db.sortieStock.findFirstOrThrow()).toMatchObject({ pieceId: b.p2.id, quantite: 7, motif: "Nettoyage", userId: b.meca.id, ordreId: null });
  });

  it("l'atelier ne voit pas les prix, ne rattache que ses propres OR et ne voit que ses sorties ; le Magasin voit tout", async () => {
    courant = meca();
    const pieces = (await json(await sortiesPieces(req("/api/sorties/pieces?q=P1"), ctx()))).data as unknown as Record<string, unknown>[];
    expect(pieces[0]).toEqual({ id: b.p1.id, reference: "P1", nom: "Plaquettes", stock: 5 });

    courant = sec();
    const { id: devisId } = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [ligne(b.p1.id, 1)] });
    await validerDevis(devisId, creneau(b.meca.id));
    const ordre = await db.ordreReparation.findUniqueOrThrow({ where: { devisId } });
    const autre = await db.user.create({ data: { email: "m2@t.fr", passwordHash: "x", firstName: "M2", lastName: "T", role: "MECANICIEN" } });
    await db.ordreReparation.update({ where: { id: ordre.id }, data: { userId: autre.id } });

    courant = meca();
    expect((await sortiePost(req("/api/sorties", "POST", { pieceId: b.p1.id, quantite: 1, ordreId: ordre.id }), ctx())).status).toBe(400);
    expect((await sortiePost(req("/api/sorties", "POST", { pieceId: b.p1.id, quantite: 1 }), ctx())).status).toBe(200);
    courant = sec();
    expect((await sortiePost(req("/api/sorties", "POST", { pieceId: b.p1.id, quantite: 2, ordreId: ordre.id }), ctx())).status).toBe(200);

    courant = meca();
    expect(((await json(await sortiesGet(req("/api/sorties"), ctx()))).data as unknown as { total: number }).total).toBe(1);
    courant = sec();
    const tout = (await json(await sortiesGet(req("/api/sorties"), ctx()))).data as unknown as { total: number; items: { ordre: { numero: string } | null }[] };
    expect(tout.total).toBe(2);
    expect(tout.items[0].ordre?.numero).toBe(ordre.numero);
  });
});
