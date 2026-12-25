import "server-only";
import { coordonneesFacture } from "@/lib/client-fige";
import { db } from "@/lib/db";
import { totalLigneHT } from "@/lib/money";
import { genererPdf } from "@/lib/pdf/document";
import { garagePdf, lignesPdf } from "@/lib/pdf/lignes";

/** PDF d'un avoir : comme une facture, titré « Avoir », avec la référence de la facture d'origine. */
export async function pdfAvoir(id: string): Promise<{ nom: string; pdf: Uint8Array } | null> {
  const [a, garage] = await Promise.all([
    db.avoir.findUnique({ where: { id }, include: { client: true, facture: { select: { numero: true, dateEmission: true } }, lignes: { orderBy: { position: "asc" }, include: { ligneFacture: { select: { type: true, description: true } } } } } }),
    garagePdf(),
  ]);
  if (!a || !garage) return null;
  const pdf = await genererPdf({
    titre: "Avoir",
    numero: a.numero,
    dateEmission: a.dateEmission,
    garage,
    client: (({ nom, adresse, email, siret }) => ({ nom, adresse, email, siret }))(coordonneesFacture(a)),
    lignes: await lignesPdf(
      a.lignes.map((l) => ({
        type: l.ligneFacture.type,
        designation: l.designation,
        description: l.ligneFacture.description,
        quantite: l.quantite,
        prixUnitaireHT: l.prixUnitaireHT,
        prixUnitaireTTC: l.prixUnitaireTTC,
        prixCatalogueHT: null,
        tvaRate: l.tvaRate,
        totalHT: totalLigneHT({ quantite: Number(l.quantite), prixUnitaireHT: Number(l.prixUnitaireHT), prixUnitaireTTC: l.prixUnitaireTTC === null ? null : Number(l.prixUnitaireTTC), tvaRate: Number(l.tvaRate) }),
        pieceId: l.pieceId,
      })),
      garage.affichageRemise,
    ),
    totaux: { totalHT: Number(a.totalHT), totalTVA: Number(a.totalTVA), totalTTC: Number(a.totalTTC) },
    notes: [
      `Avoir sur la facture ${a.facture.numero ?? ""} du ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" }).format(a.facture.dateEmission)}.`,
      a.remboursement === "REMBOURSE" ? "Montant remboursé au client." : "Montant à déduire d'une prochaine facture.",
    ],
  });
  return { nom: a.numero, pdf };
}
