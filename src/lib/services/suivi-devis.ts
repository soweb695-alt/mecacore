import "server-only";
import { lireComposition } from "@/lib/composition";
import { db } from "@/lib/db";
import { heureFR } from "@/lib/format";
import { ajouterJoursStr, jourParis } from "@/lib/time";

export type TonSuivi = "danger" | "warn" | "ok" | "info" | "neutral";
export type Suivi = { texte: string; ton: TonSuivi }[];

const JOUR = 24 * 3600 * 1000;
const joursDepuis = (d: Date, now: Date) => Math.floor((now.getTime() - d.getTime()) / JOUR);

/** « il y a 2 h », « il y a 3 j » */
function ilYa(d: Date, now: Date) {
  const min = Math.max(1, Math.round((now.getTime() - d.getTime()) / 60000));
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

/** « aujourd'hui 10:00 », « demain 10:00 », « jeu. 24/12 14:00 » */
function quand(d: Date, aujourdhui: string) {
  const jour = jourParis(d);
  if (jour === aujourdhui) return `aujourd'hui ${heureFR(d)}`;
  if (jour === ajouterJoursStr(aujourdhui, 1)) return `demain ${heureFR(d)}`;
  return `${new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" }).format(d)} ${heureFR(d)}`;
}

/**
 * Colonne « Suivi » de la page Devis. Brouillon : modifié il y a…, ou pas envoyé depuis plus de 3 jours (orange).
 * Envoyé : envoyé aujourd'hui / hier, ou sans réponse depuis plus de 3 jours (rouge) — compté depuis la dernière
 * modification du devis. Validé : prochain rendez-vous (vert), pièces à commander (orange), pièces prêtes à retirer,
 * ou pas de rendez-vous.
 */
export async function suiviDevis(ids: string[], now = new Date()): Promise<Map<string, Suivi>> {
  const out = new Map<string, Suivi>();
  if (ids.length === 0) return out;
  const liste = await db.devis.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      type: true,
      statut: true,
      updatedAt: true,
      lignes: { select: { type: true, pieceId: true, composition: true } },
      rendezVous: { where: { debut: { gte: now }, statut: { in: ["PLANIFIE", "CONFIRME"] } }, orderBy: { debut: "asc" }, take: 1, select: { debut: true } },
      bonLivraison: { select: { statut: true } },
      facture: { select: { numero: true } },
    },
  });
  const pieceIds = new Set<string>();
  for (const d of liste) if (d.statut === "VALIDE") for (const l of d.lignes) {
    if (l.type === "PIECE" && l.pieceId) pieceIds.add(l.pieceId);
    for (const p of lireComposition(l.composition)) pieceIds.add(p.pieceId);
  }
  const negatives = new Set((await db.piece.findMany({ where: { id: { in: [...pieceIds] }, stock: { lt: 0 } }, select: { id: true } })).map((p) => p.id));
  const aujourdhui = jourParis(now);

  for (const d of liste) {
    const s: Suivi = [];
    const j = joursDepuis(d.updatedAt, now);
    if (d.statut === "BROUILLON") s.push(j > 3 ? { texte: `Pas envoyé depuis ${j} j`, ton: "warn" } : { texte: `Modifié ${ilYa(d.updatedAt, now)}`, ton: "neutral" });
    if (d.statut === "ENVOYE") {
      const jour = jourParis(d.updatedAt);
      s.push(
        j > 3
          ? { texte: `Sans réponse depuis ${j} j`, ton: "danger" }
          : { texte: jour === aujourdhui ? `Envoyé aujourd'hui ${heureFR(d.updatedAt)}` : jour === ajouterJoursStr(aujourdhui, -1) ? "Envoyé hier" : `Envoyé ${ilYa(d.updatedAt, now)}`, ton: "neutral" },
      );
    }
    if (d.statut === "VALIDE") {
      const manquantes = new Set<string>();
      for (const l of d.lignes) {
        if (l.type === "PIECE" && l.pieceId && negatives.has(l.pieceId)) manquantes.add(l.pieceId);
        for (const p of lireComposition(l.composition)) if (negatives.has(p.pieceId)) manquantes.add(p.pieceId);
      }
      if (d.facture?.numero) s.push({ texte: "Facturé", ton: "neutral" });
      else if (d.rendezVous[0]) s.push({ texte: `RDV ${quand(d.rendezVous[0].debut, aujourdhui)}`, ton: "ok" });
      else if (d.type === "PIECE") {
        const bl = d.bonLivraison?.statut;
        s.push(bl === "PRETE" ? { texte: "Pièces prêtes à retirer", ton: "info" } : bl === "LIVREE" ? { texte: "Pièces livrées", ton: "neutral" } : { texte: "Pièces à préparer", ton: "neutral" });
      } else s.push({ texte: "Pas de rendez-vous", ton: "neutral" });
      if (manquantes.size > 0 && !d.facture?.numero) s.push({ texte: `${manquantes.size} pièce${manquantes.size > 1 ? "s" : ""} à commander`, ton: "warn" });
    }
    if (d.statut === "REJETE") s.push({ texte: "Refusé par le client", ton: "neutral" });
    out.set(d.id, s);
  }
  return out;
}
