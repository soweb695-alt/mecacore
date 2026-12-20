import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as etatBrevo, POST as testBrevo } from "@/app/api/integrations/email/route";
import { db } from "@/lib/db";
import { avecGarage } from "@/lib/tenant";
import { creerGarage, resetDb, seedBase, GARAGE_TEST } from "./helpers";

let courant = { id: "admin", tenantId: GARAGE_TEST, role: "ADMIN", email: "a@a.fr", firstName: "A", lastName: "A" };
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => courant }));

const fetchMock = vi.fn();
const req = (body: unknown) => new NextRequest("http://localhost/api/integrations/email", { method: "POST", headers: { host: "localhost", "content-type": "application/json" }, body: JSON.stringify(body) });
const ctx = { params: Promise.resolve({}) };

beforeEach(async () => {
  await resetDb();
  await seedBase();
  vi.stubEnv("BREVO_API_KEY", "cle-brevo");
  vi.stubEnv("BREVO_SENDER_EMAIL", "garage@example.com");
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("e-mails de plusieurs garages", () => {
  it("l'e-mail de test part pour chaque garage (clés d'envoi propres à chaque garage)", async () => {
    expect((await testBrevo(req({ destinataire: "a@garage-a.fr" }), ctx)).status).toBe(200);
    await creerGarage("garage-b", "Garage B");
    courant = { ...courant, tenantId: "garage-b" };
    const r = await avecGarage("garage-b", () => testBrevo(req({ destinataire: "b@garage-b.fr" }), ctx));
    expect(r.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("clé Brevo aux droits limités : reconnue (pas d'erreur), et l'e-mail de test renvoie l'expéditeur et la référence Brevo", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: 'api key is not authorized for resource "account"' }) });
    const etat = (await (await etatBrevo(new NextRequest("http://localhost/api/integrations/email", { headers: { host: "localhost" } }), ctx)).json()).data;
    expect(etat.compte).toMatchObject({ ok: true, restreint: true });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ messageId: "<abc@smtp-relay.mailin.fr>" }) });
    const r = (await (await testBrevo(req({ destinataire: "moi@garage.fr" }), ctx)).json()).data;
    expect(r).toMatchObject({ ok: true, expediteur: "garage@example.com", suivi: "Brevo <abc@smtp-relay.mailin.fr>" });
  });
});
