import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as testBrevo } from "@/app/api/integrations/email/route";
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
});
