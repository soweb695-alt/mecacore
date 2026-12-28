import "server-only";
import { db } from "@/lib/db";
import { round2 } from "@/lib/money";
import { garageCourant } from "@/lib/tenant";
import { ajouterJoursStr, jourParis, lundiDe, parisVersUtc } from "@/lib/time";

/** Couleur de la barre d'objectif : rouge jusqu'à 40 %, orange de 40 à 70 %, vert à partir de 70 % (au-delà de 100 % compris). */
export const tonObjectif = (pct: number): "danger" | "warn" | "ok" => (pct < 40 ? "danger" : pct < 70 ? "warn" : "ok");

export interface Objectif {
  realiseHT: number;
  realiseTTC: number;
  /** Null : pas d'objectif fixé (Paramètres › Objectifs). */
  objectifHT: number | null;
  pct: number | null;
}

export interface SemaineCA {
  /** « S49 · 1–6 déc. » */
  libelle: string;
  ht: number;
  enCours: boolean;
}

const TYPES = ["PIECE", "MAIN_OEUVRE", "FORFAIT", "FRAIS_DIVERS"] as const;
export type TypeRepartition = (typeof TYPES)[number];

/** Numéro de semaine ISO d'un jour (YYYY-MM-DD). */
function semaineIso(jour: string) {
  const [y, m, d] = jour.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow + 3);
  const premierJeudi = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((dt.getTime() - premierJeudi.getTime()) / 864e5 - 3 + ((premierJeudi.getUTCDay() + 6) % 7)) / 7);
}

/**
 * Tableau de bord : chiffre d'affaires de la semaine et du mois face aux objectifs, répartition du chiffre d'affaires du
 * mois (pièces, main d'œuvre, forfaits, frais) et chiffre d'affaires par semaine du mois. Factures émises seulement
 * (hors brouillons et annulées), à leur date d'émission, heure de Paris.
 */
export async function tableauObjectifs(now = new Date()) {
  const aujourdhui = jourParis(now);
  const debutMois = `${aujourdhui.slice(0, 7)}-01`;
  // 1er du mois suivant (borne exclue).
  const finMois = `${ajouterJoursStr(debutMois, 31).slice(0, 7)}-01`;
  const lundi = lundiDe(aujourdhui);
  const du = lundi < debutMois ? lundi : debutMois;
  const [params, factures] = await Promise.all([
    db.parametreGarage.findUnique({ where: { tenantId: await garageCourant() }, select: { objectifSemaineHT: true, objectifMoisHT: true } }),
    db.facture.findMany({
      where: { statut: { notIn: ["ANNULEE", "BROUILLON"] }, dateEmission: { gte: parisVersUtc(`${du}T00:00`), lt: parisVersUtc(`${finMois}T00:00`) } },
      select: { dateEmission: true, totalHT: true, totalTTC: true, lignes: { select: { type: true, totalHT: true } } },
    }),
  ]);
  const objectifSemaine = params?.objectifSemaineHT == null ? null : Number(params.objectifSemaineHT);
  const objectifMois = params?.objectifMoisHT == null ? null : Number(params.objectifMoisHT);

  const semaine = { ht: 0, ttc: 0 };
  const mois = { ht: 0, ttc: 0 };
  const repartition: Record<TypeRepartition, number> = { PIECE: 0, MAIN_OEUVRE: 0, FORFAIT: 0, FRAIS_DIVERS: 0 };
  const parJour = new Map<string, number>();
  for (const f of factures) {
    const jour = jourParis(f.dateEmission);
    const ht = Number(f.totalHT);
    const ttc = Number(f.totalTTC);
    if (jour >= lundi) {
      semaine.ht += ht;
      semaine.ttc += ttc;
    }
    if (jour < debutMois) continue;
    mois.ht += ht;
    mois.ttc += ttc;
    parJour.set(jour, (parJour.get(jour) ?? 0) + ht);
    // Remise globale de la facture : répartie au prorata des lignes.
    const brut = f.lignes.reduce((s, l) => s + Number(l.totalHT), 0);
    const ratio = brut !== 0 ? ht / brut : 0;
    for (const l of f.lignes) if ((TYPES as readonly string[]).includes(l.type)) repartition[l.type as TypeRepartition] += Number(l.totalHT) * ratio;
  }

  // Semaines (lundi → dimanche) qui touchent le mois, bornées au mois.
  const mot = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
  const semaines: SemaineCA[] = [];
  for (let l = lundiDe(debutMois); l < finMois; l = ajouterJoursStr(l, 7)) {
    const debut = l < debutMois ? debutMois : l;
    const fin = ajouterJoursStr(l, 6) >= finMois ? ajouterJoursStr(finMois, -1) : ajouterJoursStr(l, 6);
    let ht = 0;
    for (let j = debut; j <= fin; j = ajouterJoursStr(j, 1)) ht += parJour.get(j) ?? 0;
    const moisCourt = mot.format(new Date(`${fin}T12:00:00Z`));
    semaines.push({ libelle: `S${semaineIso(l)} · ${Number(debut.slice(8))}–${Number(fin.slice(8))} ${moisCourt}`, ht: round2(ht), enCours: aujourdhui >= debut && aujourdhui <= fin });
  }

  const obj = (r: { ht: number; ttc: number }, objectif: number | null): Objectif => ({
    realiseHT: round2(r.ht),
    realiseTTC: round2(r.ttc),
    objectifHT: objectif,
    pct: objectif && objectif > 0 ? Math.round((r.ht / objectif) * 100) : null,
  });
  const libelleMois = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${debutMois}T12:00:00Z`));
  return {
    semaine: obj(semaine, objectifSemaine),
    mois: obj(mois, objectifMois),
    /** Jours restants dans le mois, aujourd'hui compris. */
    joursRestants: Math.round((Date.parse(`${finMois}T00:00:00Z`) - Date.parse(`${aujourdhui}T00:00:00Z`)) / 864e5),
    repartition: TYPES.map((t) => ({ type: t, ht: round2(repartition[t]) })),
    semaines,
    objectifSemaineHT: objectifSemaine,
    libelleMois,
  };
}
