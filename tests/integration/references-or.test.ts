import { inflateSync } from "node:zlib";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/session";

let courant: CurrentUser | null = null;
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => courant }));

import { db } from "@/lib/db";
import { GET as fichierGet } from "@/app/api/fichiers/[...cle]/route";
import { piecesParPrestation } from "@/lib/composition";
import { pdfDevis } from "@/lib/pdf/devis";
import { pdfOrdreARemplir } from "@/lib/pdf/ordre";
import { creerDevis, validerDevis } from "@/lib/services/devis";
import { ajouterPhoto, enregistrerSignature } from "@/lib/services/ordres";
import { enregistrerTarif } from "@/lib/services/tarifs";
import { creneau, ligne, resetDb, seedBase , GARAGE_TEST } from "./helpers";

let b: Awaited<ReturnType<typeof seedBase>>;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const espace = (t: string) => t.split("").join("\n");
/** pdf-lib écrit « stream\n…\nendstream » : le dernier octet compressé peut valoir \r, il ne faut pas le retirer. */
function textePdf(pdf: Uint8Array): string {
  let out = "";
  for (const m of Buffer.from(pdf).toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\nendstream/g)) {
    try {
      const flux = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
      for (const h of flux.matchAll(/<([0-9A-Fa-f]+)>/g)) out += `${Buffer.from(h[1], "hex").toString("latin1")}\n`;
    } catch {
      /* flux binaire */
    }
  }
  return out;
}

beforeEach(async () => {
  await resetDb();
  b = await seedBase();
  courant = { id: b.user.id, tenantId: GARAGE_TEST, role: "SECRETARIAT", email: "s@a.fr", firstName: "S", lastName: "S" };
});

describe("références sur les devis et factures", () => {
  it("PDF : colonne Réf., références des pièces du forfait sur la ligne (sans leur nom), descriptif sur plusieurs lignes sans « ? »", async () => {
    const t = await enregistrerTarif({ type: "FORFAIT", libelle: "Vidange", description: "x", montantHT: 89, actif: true, pieces: [{ pieceId: b.p2.id, quantite: 2 }] });
    const { id } = await creerDevis(b.user.id, {
      type: "PIECE",
      clientId: b.client.id,
      lignes: [
        { type: "FORFAIT", designation: "Forfait vidange", description: "Vidange moteur.\nContrôle des niveaux.", quantite: 1, prixUnitaireHT: 89, tvaRate: 20, tarifId: t.id },
        { ...ligne(b.p1.id, 1), designation: "Plaquettes (P1)" },
      ],
    });
    const texte = textePdf((await pdfDevis(id))!.pdf);
    expect(texte).toContain("Vidange moteur.\nContr\xf4le des niveaux.");
    expect(texte).not.toContain("moteur.?");
    // Pièces du forfait : seulement leur référence (× quantité au-delà de 1) dans la colonne Réf. de la ligne.
    expect(texte).toContain("P2 x 2");
    expect(texte).not.toContain("inclus dans le forfait");
    expect(texte).not.toContain("Filtre");
    // La référence n'est imprimée qu'une fois (colonne Réf.), plus dans la désignation.
    expect(texte).toContain("Plaquettes\nP1\n");
    expect(texte).not.toContain("Plaquettes (P1)");
  });

  it("atelier : chaque pièce suit la prestation placée au-dessus d'elle dans le devis", () => {
    const r = piecesParPrestation([
      { type: "PIECE", designation: "Liquide (LQ-1)", quantite: 1, reference: "LQ-1" },
      { type: "MAIN_OEUVRE", designation: "Remplacement plaquettes", quantite: 1.5 },
      { type: "PIECE", designation: "Plaquettes", quantite: 1, reference: "PLQ" },
      { type: "FORFAIT", designation: "Vidange", quantite: 2, composition: [{ pieceId: "x", reference: "FH", nom: "Filtre", quantite: 1 }] },
      { type: "FRAIS_DIVERS", designation: "Recyclage", quantite: 1 },
      { type: "PIECE", designation: "Bougies", quantite: 4, reference: "BG" },
    ]);
    expect(r.seules).toEqual([{ reference: "LQ-1", nom: "Liquide", quantite: 1 }]);
    expect(r.prestations).toEqual([
      { designation: "Remplacement plaquettes", pieces: [{ reference: "PLQ", nom: "Plaquettes", quantite: 1 }] },
      { designation: "Vidange", pieces: [{ reference: "FH", nom: "Filtre", quantite: 2 }, { reference: "BG", nom: "Bougies", quantite: 4 }] },
    ]);
  });
});

describe("ordre de réparation", () => {
  async function ordre() {
    const { id } = await creerDevis(b.user.id, { type: "MECANIQUE", clientId: b.client.id, vehiculeId: b.vehicule.id, lignes: [{ type: "MAIN_OEUVRE", designation: "Freinage", quantite: 1, prixUnitaireHT: 60, tvaRate: 20 }, ligne(b.p1.id, 1)] });
    return (await validerDevis(id, creneau(b.meca.id))).ordre!.id;
  }

  it("photo et signature du client enregistrées en base, puis servies", async () => {
    const id = await ordre();
    const photo = await ajouterPhoto(id, b.meca.id, new File([Buffer.from(PNG, "base64")], "p.png", { type: "image/png" }));
    expect((await db.photoOR.findUniqueOrThrow({ where: { id: photo.id }, select: { data: true, mime: true } })).mime).toBe("image/png");
    await enregistrerSignature(id, `data:image/png;base64,${PNG}`);
    const o = await db.ordreReparation.findUniqueOrThrow({ where: { id }, select: { signatureData: true, signatureUrl: true } });
    expect(o.signatureData?.length).toBeGreaterThan(0);
    for (const cle of [photo.url, o.signatureUrl!]) {
      const r = await fichierGet(new NextRequest(`http://localhost/api/fichiers/${cle}`, { headers: { host: "localhost" } }), { params: Promise.resolve({ cle: cle.split("/") }) });
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("image/png");
    }
  });

  it("OR à remplir à la main : travaux prévus imprimés, zones vides, sans prix", async () => {
    const t = textePdf((await pdfOrdreARemplir(await ordre()))!.pdf);
    expect(t).toContain("Freinage");
    for (const zone of ["TRAVAUX R\xc9ALIS\xc9S", "PI\xc8CES UTILIS\xc9ES", "OBSERVATIONS", "TECHNICIEN"]) expect(t).toContain(espace(zone));
    expect(t).not.toMatch(/\d+,\d{2}\s?(\x80|EUR)/);
  });
});
