import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { pdfDevis } from "@/lib/pdf/devis";
import { pdfFacture } from "@/lib/pdf/facture";
import { lignesPdf } from "@/lib/pdf/lignes";
import { pdfOrdre } from "@/lib/pdf/ordre";
import { avecTitresSections, groupesSections, sectionsDesLignes } from "@/lib/sections";
import { creerDevis, validerDevis } from "@/lib/services/devis";
import { creerFactureDepuisDevis, creerFactureManuelle, modifierBrouillon } from "@/lib/services/factures";
import { creneau, ligne, resetDb, seedBase } from "./helpers";

let b: Awaited<ReturnType<typeof seedBase>>;
const espace = (t: string) => t.split("").join("\n");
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
});

describe("sections des devis et factures", () => {
  it("écran de saisie : titres de section ↔ section de chaque ligne ; section vide ou sans titre refusée", () => {
    let n = 0;
    const cle = () => `k${++n}`;
    const lignes = [
      { key: "a", section: "Freinage" },
      { key: "b", section: "Freinage" },
      { key: "c", section: null },
      { key: "d", section: " Entretien " },
    ];
    const rangs = avecTitresSections(lignes, cle);
    expect(rangs.map((r) => ("titreSection" in r ? `#${r.titre}` : r.key))).toEqual(["#Freinage", "a", "b", "c", "#Entretien", "d"]);
    // À l'écran, une section va jusqu'à la suivante : la ligne « c » placée sous « Freinage » en fait partie.
    expect(sectionsDesLignes(rangs).lignes.map((l) => [l.key, l.section])).toEqual([["a", "Freinage"], ["b", "Freinage"], ["c", "Freinage"], ["d", "Entretien"]]);
    // Une ligne placée avant toute section n'en fait pas partie.
    expect(groupesSections([{ section: null }, { section: "A" }, { section: "A" }]).map((g) => [g.titre, g.lignes.length])).toEqual([[null, 1], ["A", 2]]);
    expect(sectionsDesLignes([{ key: "s", titreSection: true, titre: "Vide" }, { key: "t", titreSection: true, titre: "Pneus" }, { key: "x" }]).erreur).toMatch(/Vide/);
    expect(sectionsDesLignes([{ key: "s", titreSection: true, titre: "  " }, { key: "x" }]).erreur).toMatch(/titre/);
  });

  it("devis → PDF avec titres et totaux de section ; sections reprises sur la facture ; pas de sections sur l'OR", async () => {
    const { id } = await creerDevis(b.user.id, {
      type: "MECANIQUE",
      clientId: b.client.id,
      vehiculeId: b.vehicule.id,
      lignes: [
        { ...ligne(b.p1.id, 1, 50), designation: "Plaquettes", section: "Freinage" },
        { type: "MAIN_OEUVRE", designation: "Main d'oeuvre freinage", quantite: 1, prixUnitaireHT: 60, tvaRate: 20, section: "Freinage" },
        { ...ligne(b.p2.id, 1, 10), designation: "Filtre", section: "Entretien" },
      ],
    });
    const lignes = await db.ligneDevis.findMany({ where: { devisId: id }, orderBy: { position: "asc" } });
    expect(lignes.map((l) => l.section)).toEqual(["Freinage", "Freinage", "Entretien"]);

    const devis = textePdf((await pdfDevis(id))!.pdf);
    expect(devis).toContain(espace("FREINAGE"));
    expect(devis).toContain("Total Freinage");
    expect(devis).toContain("Total Entretien");

    await validerDevis(id, creneau(b.meca.id));
    const ordre = await db.ordreReparation.findUniqueOrThrow({ where: { devisId: id } });
    expect(textePdf((await pdfOrdre(ordre.id, { prix: true }))!.pdf)).not.toContain("Total Freinage");

    const f = await creerFactureDepuisDevis(id, b.user.id);
    const lf = await db.ligneFacture.findMany({ where: { factureId: f.id }, orderBy: { position: "asc" } });
    expect(lf.map((l) => l.section)).toEqual(["Freinage", "Freinage", "Entretien"]);
    const facture = textePdf((await pdfFacture(f.id))!.pdf);
    expect(facture).toContain("Total Freinage");
    // Total HT de la section Freinage : 50 + 60.
    expect(facture).toMatch(/Total Freinage\n110,00/);
  });

  it("facture saisie directement et brouillon modifié : sections enregistrées", async () => {
    const f = await creerFactureManuelle(b.user.id, {
      clientId: b.client.id,
      brouillon: true,
      lignes: [{ type: "MAIN_OEUVRE", designation: "Diagnostic", quantite: 1, prixUnitaireHT: 40, tvaRate: 20, section: "Électricité" }],
    });
    expect((await db.ligneFacture.findFirstOrThrow({ where: { factureId: f.id } })).section).toBe("Électricité");
    await modifierBrouillon(f.id, { lignes: [{ type: "MAIN_OEUVRE", designation: "Diagnostic", quantite: 1, prixUnitaireHT: 40, tvaRate: 20, section: "  Diagnostic   moteur " }] });
    expect((await db.ligneFacture.findFirstOrThrow({ where: { factureId: f.id } })).section).toBe("Diagnostic moteur");
  });

  it("pièce comprise sans référence : sous-ligne à son nom ; avec référence : « x quantité » seulement au-delà de 1", async () => {
    const [l] = await lignesPdf([
      {
        type: "MAIN_OEUVRE",
        designation: "Vidange",
        quantite: 1,
        prixUnitaireHT: 50,
        prixCatalogueHT: null,
        tvaRate: 20,
        totalHT: 50,
        pieceId: null,
        composition: [
          { pieceId: "a", reference: "OC977", nom: "Filtre à huile", quantite: 1 },
          { pieceId: "b", reference: "EDGE5W30", nom: "Huile", quantite: 5 },
          { pieceId: "c", reference: "", nom: "Joint de vidange", quantite: 1 },
        ],
      },
    ]);
    expect(l.references).toEqual(["OC977", "EDGE5W30 x 5"]);
    expect(l.sousLignes).toEqual([{ designation: "Joint de vidange", reference: "", quantite: 1, mention: "inclus dans la prestation" }]);
  });
});
