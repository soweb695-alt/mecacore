import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { coordonneesClient } from "@/lib/client-fige";
import { db, type Tx } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { calculerStatutFacture } from "@/lib/facture-statut";
import { calculerTotaux, round2 } from "@/lib/money";
import { prochainNumero } from "@/lib/numbering";
import type { AvoirInput } from "@/lib/validators/avoir";

/** Quantité déjà reprise en avoir, par ligne de facture. */
async function dejaAvoire(tx: Tx | typeof db, factureId: string) {
  const ls = await tx.ligneAvoir.findMany({ where: { avoir: { factureId } }, select: { ligneFactureId: true, quantite: true } });
  const m = new Map<string, number>();
  for (const l of ls) m.set(l.ligneFactureId, round2((m.get(l.ligneFactureId) ?? 0) + Number(l.quantite)));
  return m;
}

/** Lignes d'une facture émise qui peuvent encore être reprises en avoir (quantité restante > 0). */
export async function lignesAvoirables(factureId: string) {
  const f = await db.facture.findUnique({ where: { id: factureId }, select: { lignes: { orderBy: { position: "asc" } } } });
  if (!f) return [];
  const deja = await dejaAvoire(db, factureId);
  return f.lignes
    .filter((l) => Number(l.quantite) > 0)
    .map((l) => ({
      id: l.id,
      designation: l.designation,
      type: l.type,
      pieceId: l.pieceId,
      quantite: Number(l.quantite),
      restante: round2(Number(l.quantite) - (deja.get(l.id) ?? 0)),
      prixUnitaireHT: Number(l.prixUnitaireHT),
      prixUnitaireTTC: l.prixUnitaireTTC === null ? null : Number(l.prixUnitaireTTC),
      tvaRate: Number(l.tvaRate),
    }))
    .filter((l) => l.restante > 0);
}

/**
 * Avoir sur une facture émise : lignes et quantités choisies (jamais plus que facturé, avoirs précédents compris),
 * numéro de la suite « AV ». Les pièces cochées (après confirmation) reviennent dans le stock. Une remise globale de la
 * facture s'applique à l'avoir dans la même proportion.
 */
export async function creerAvoir(userId: string, factureId: string, input: AvoirInput) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Facture" WHERE id = ${factureId} FOR UPDATE`;
    const f = await tx.facture.findUnique({ where: { id: factureId }, include: { lignes: true, client: true } });
    if (!f) throw new ApiError(404, "Facture introuvable", "INTROUVABLE");
    if (!f.numero || f.statut === "BROUILLON") throw new ApiError(409, "Émettez la facture avant de faire un avoir", "STATUT_INVALIDE");
    if (f.statut === "ANNULEE") throw new ApiError(409, "Cette facture est annulée", "STATUT_INVALIDE");
    const deja = await dejaAvoire(tx, factureId);
    const lignes = input.lignes.map((x, i) => {
      const l = f.lignes.find((y) => y.id === x.ligneFactureId);
      if (!l || Number(l.quantite) <= 0) throw new ApiError(400, "Ligne de facture inconnue", "LIGNE_INVALIDE");
      const restante = round2(Number(l.quantite) - (deja.get(l.id) ?? 0));
      if (x.quantite > restante + 0.001) throw new ApiError(400, `« ${l.designation} » : ${restante} au plus (déjà repris en avoir ou quantité facturée)`, "QUANTITE_INVALIDE");
      if (l.pieceId && !Number.isInteger(x.quantite)) throw new ApiError(400, "La quantité d'une pièce doit être un nombre entier", "QUANTITE_INVALIDE");
      return { l, quantite: x.quantite, remiseEnStock: !!x.remiseEnStock && l.type === "PIECE" && !!l.pieceId, position: i };
    });
    if (new Set(lignes.map((x) => x.l.id)).size !== lignes.length) throw new ApiError(400, "Une ligne est en double", "LIGNE_INVALIDE");

    const brut = calculerTotaux(lignes.map(({ l, quantite }) => ({ quantite, prixUnitaireHT: Number(l.prixUnitaireHT), prixUnitaireTTC: l.prixUnitaireTTC === null ? null : Number(l.prixUnitaireTTC), tvaRate: Number(l.tvaRate) })));
    // Remise globale de la facture : même proportion sur l'avoir.
    const ratio = f.totalHTAvantRemise !== null && Number(f.totalHTAvantRemise) > 0 ? Number(f.totalHT) / Number(f.totalHTAvantRemise) : 1;
    const totalTTC = round2(brut.totalTTC * ratio);
    const totalHT = round2(brut.totalHT * ratio);
    const totalTVA = round2(totalTTC - totalHT);
    // Jamais plus que la facture, avoirs précédents compris.
    const avoirsAvant = await tx.avoir.aggregate({ where: { factureId }, _sum: { totalTTC: true } });
    if (totalTTC > round2(Number(f.totalTTC) - Number(avoirsAvant._sum.totalTTC ?? 0)) + 0.001) throw new ApiError(400, "L'avoir dépasse le montant restant de la facture", "MONTANT_INVALIDE");

    for (const x of lignes) if (x.remiseEnStock) await tx.piece.update({ where: { id: x.l.pieceId! }, data: { stock: { increment: x.quantite } } });

    const numero = await prochainNumero(tx, "AVOIR");
    const a = await tx.avoir.create({
      data: {
        numero,
        factureId,
        clientId: f.clientId,
        userId,
        totalHT,
        totalTVA,
        totalTTC,
        remboursement: input.remboursement,
        clientFige: (f.clientFige ?? coordonneesClient(f.client)) as Prisma.InputJsonValue,
        lignes: {
          create: lignes.map(({ l, quantite, remiseEnStock, position }) => ({
            ligneFactureId: l.id,
            designation: l.designation,
            quantite,
            prixUnitaireHT: l.prixUnitaireHT,
            prixUnitaireTTC: l.prixUnitaireTTC,
            tvaRate: l.tvaRate,
            pieceId: l.pieceId,
            remiseEnStock,
            position,
          })),
        },
      },
      select: { id: true, numero: true, totalTTC: true },
    });
    return { id: a.id, numero: a.numero, totalTTC: Number(a.totalTTC) };
  });
}

/** Avoirs « à déduire » du client qui ont encore un montant disponible. */
export async function avoirsDisponibles(clientId: string) {
  const ls = await db.avoir.findMany({ where: { clientId, remboursement: "A_DEDUIRE" }, orderBy: { dateEmission: "asc" }, select: { id: true, numero: true, totalTTC: true, montantUtilise: true } });
  return ls.map((a) => ({ id: a.id, numero: a.numero, disponible: round2(Number(a.totalTTC) - Number(a.montantUtilise)) })).filter((a) => a.disponible > 0);
}

/** « Utiliser l'avoir » : paiement « Avoir » sur une facture du même client, au plus le reste à payer. */
export async function utiliserAvoir(factureId: string, avoirId: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Facture" WHERE id = ${factureId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Avoir" WHERE id = ${avoirId} FOR UPDATE`;
    const [f, a] = await Promise.all([tx.facture.findUnique({ where: { id: factureId } }), tx.avoir.findUnique({ where: { id: avoirId } })]);
    if (!f || !a) throw new ApiError(404, "Facture ou avoir introuvable", "INTROUVABLE");
    if (f.statut === "BROUILLON" || f.statut === "ANNULEE") throw new ApiError(409, "Cette facture ne peut pas recevoir de paiement", "STATUT_INVALIDE");
    if (a.clientId !== f.clientId) throw new ApiError(400, "Cet avoir appartient à un autre client", "AVOIR_INVALIDE");
    if (a.remboursement !== "A_DEDUIRE") throw new ApiError(409, "Cet avoir a été remboursé au client", "AVOIR_INVALIDE");
    const dispo = round2(Number(a.totalTTC) - Number(a.montantUtilise));
    const total = Number(f.totalTTC);
    const reste = round2(total - Number(f.montantPaye));
    if (dispo <= 0) throw new ApiError(409, "Cet avoir est déjà entièrement utilisé", "AVOIR_INVALIDE");
    if (reste <= 0) throw new ApiError(409, "Cette facture est déjà soldée", "DEJA_PAYEE");
    const montant = Math.min(dispo, reste);
    await tx.paiement.create({ data: { factureId, montant, mode: "AVOIR", avoirId, reference: a.numero } });
    await tx.avoir.update({ where: { id: avoirId }, data: { montantUtilise: round2(Number(a.montantUtilise) + montant) } });
    const montantPaye = round2(Number(f.montantPaye) + montant);
    const statut = calculerStatutFacture({ totalTTC: total, montantPaye, dateEcheance: f.dateEcheance });
    await tx.facture.update({ where: { id: factureId }, data: { montantPaye, statut } });
    return { id: factureId, montant, statut, reste: round2(total - montantPaye) };
  });
}
