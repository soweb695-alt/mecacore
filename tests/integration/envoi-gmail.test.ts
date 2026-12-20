import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GARAGE_TEST, resetDb, seedBase } from "./helpers";

const { verify, sendMail, createTransport } = vi.hoisted(() => {
  const verify = vi.fn();
  const sendMail = vi.fn();
  return { verify, sendMail, createTransport: vi.fn(() => ({ verify, sendMail })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => ({ id: "admin", tenantId: GARAGE_TEST, role: "ADMIN", email: "a@a.fr", firstName: "A", lastName: "A" }) }));

import { DELETE as gmailDelete, PUT as gmailPut } from "@/app/api/integrations/email/gmail/route";
import { POST as testEmail } from "@/app/api/integrations/email/route";
import { chiffrer, dechiffrer } from "@/lib/chiffrement";
import { db } from "@/lib/db";
import { envoyerEmail } from "@/lib/services/messages";
import { garageCourant } from "@/lib/tenant";

const req = (url: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${url}`, { method, headers: { host: "localhost", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const ctx = { params: Promise.resolve({}) };
const fetchMock = vi.fn();

beforeEach(async () => {
  await resetDb();
  await seedBase();
  verify.mockReset().mockResolvedValue(true);
  sendMail.mockReset().mockResolvedValue({ messageId: "<id@gmail.com>" });
  createTransport.mockClear();
  vi.stubEnv("NEXTAUTH_SECRET", "secret-de-test-assez-long-pour-chiffrer");
  vi.stubEnv("BREVO_API_KEY", "cle-brevo");
  vi.stubEnv("BREVO_SENDER_EMAIL", "garage@example.com");
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("envoi des e-mails par le compte Gmail du garage", () => {
  it("chiffrement : relecture exacte, valeur altérée illisible", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "secret-de-test-assez-long-pour-chiffrer");
    const c = chiffrer("abcdabcdabcdabcd");
    expect(c).not.toContain("abcd");
    expect(dechiffrer(c)).toBe("abcdabcdabcdabcd");
    expect(dechiffrer(c.slice(0, -2) + "xx")).toBeNull();
  });

  it("compte vérifié par Google puis enregistré chiffré ; les e-mails partent par Gmail (pas par Brevo)", async () => {
    const r = await gmailPut(req("/api/integrations/email/gmail", "PUT", { adresse: "SAS.AisParts@gmail.com", motDePasse: "abcd efgh ijkl mnop" }), ctx);
    expect(r.status).toBe(200);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: "sas.aisparts@gmail.com", pass: "abcdefghijklmnop" } }));
    const p = await db.parametreGarage.findUniqueOrThrow({ where: { tenantId: await garageCourant() }, select: { gmailAdresse: true, gmailMotDePasse: true, email: true, nomGarage: true } });
    expect(p.gmailAdresse).toBe("sas.aisparts@gmail.com");
    expect(p.gmailMotDePasse).not.toContain("abcd");
    expect(dechiffrer(p.gmailMotDePasse)).toBe("abcdefghijklmnop");
    // Lecture ordinaire des paramètres : le mot de passe chiffré n'est jamais renvoyé.
    expect(await db.parametreGarage.findUniqueOrThrow({ where: { tenantId: await garageCourant() } })).not.toHaveProperty("gmailMotDePasse");

    const res = await envoyerEmail({ cle: "essai:1", template: "devis", destinataire: "client@x.fr", subject: "Votre devis", html: "<p>x</p>", attachments: [{ name: "DEV-1.pdf", content: Buffer.from("pdf") }] });
    expect(res).toBe("envoye");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: { name: p.nomGarage, address: "sas.aisparts@gmail.com" }, to: "client@x.fr", replyTo: p.email, subject: "Votre devis", attachments: [{ filename: "DEV-1.pdf", content: Buffer.from("pdf") }] }),
    );
    expect(await db.messageLog.findUniqueOrThrow({ where: { cle: "essai:1" } })).toMatchObject({ statut: "ENVOYE", erreur: "Réf. <id@gmail.com>" });

    const t = (await (await testEmail(req("/api/integrations/email", "POST", { destinataire: "moi@x.fr" }), ctx)).json()).data;
    expect(t).toMatchObject({ ok: true, expediteur: "sas.aisparts@gmail.com" });
  });

  it("mot de passe refusé par Google : rien n'est enregistré ; échec d'envoi tracé ; retrait → retour à Brevo", async () => {
    verify.mockRejectedValueOnce(Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 }));
    const r = await gmailPut(req("/api/integrations/email/gmail", "PUT", { adresse: "g@gmail.com", motDePasse: "abcdefghijklmnop" }), ctx);
    expect(r.status).toBe(400);
    expect((await r.json()).error.message).toMatch(/refusé par Google/);
    expect((await db.parametreGarage.findFirstOrThrow({ select: { gmailAdresse: true } })).gmailAdresse).toBeNull();
    expect((await gmailPut(req("/api/integrations/email/gmail", "PUT", { adresse: "g@gmail.com", motDePasse: "court" }), ctx)).status).toBe(400);

    await gmailPut(req("/api/integrations/email/gmail", "PUT", { adresse: "g@gmail.com", motDePasse: "abcdefghijklmnop" }), ctx);
    sendMail.mockRejectedValueOnce(Object.assign(new Error("limit"), { responseCode: 421 }));
    expect(await envoyerEmail({ cle: "essai:2", template: "devis", destinataire: "c@x.fr", subject: "s", html: "h" })).toBe("echec");
    expect((await db.messageLog.findUniqueOrThrow({ where: { cle: "essai:2" } })).erreur).toMatch(/limite quotidienne/);

    expect((await gmailDelete(req("/api/integrations/email/gmail", "DELETE"), ctx)).status).toBe(200);
    expect(await envoyerEmail({ cle: "essai:3", template: "devis", destinataire: "c@x.fr", subject: "s", html: "h" })).toBe("envoye");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
