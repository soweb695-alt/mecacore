import Link from "next/link";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { eur } from "@/lib/format";
import { prixTTCDepuisHT } from "@/lib/money";
import { tonObjectif, type Objectif, type SemaineCA, type TypeRepartition } from "@/lib/services/objectifs";
import { cn } from "@/lib/utils";

const COULEUR_BARRE = { danger: "bg-destructive", warn: "bg-amber-500", ok: "bg-green-600" } as const;
const euro0 = (n: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n)} €`;

function BarreObjectif({ titre, o, reste, compact = false }: { titre: string; o: Objectif; reste?: string; compact?: boolean }) {
  if (o.objectifHT === null || o.pct === null) {
    return (
      <div className="text-sm">
        <div className="flex justify-between">
          <b>{titre}</b>
          <span>
            {euro0(o.realiseHT)} HT · {euro0(o.realiseTTC)} TTC
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Pas d&apos;objectif fixé.</p>
      </div>
    );
  }
  const ton = tonObjectif(o.pct);
  return (
    <div className="text-sm">
      <div className="mb-1 flex flex-wrap justify-between gap-x-3">
        <b>{titre}</b>
        <span className="tabular-nums">
          {!compact && `${euro0(o.realiseHT)} HT / ${euro0(o.objectifHT)} HT · `}
          <b className={cn(ton === "danger" && "text-destructive", ton === "warn" && "text-warning", ton === "ok" && "text-success")}>{o.pct} %</b>
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Objectif ${titre.toLowerCase()}`} aria-valuenow={o.pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full rounded-full", COULEUR_BARRE[ton])} style={{ width: `${Math.min(100, o.pct)}%` }} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
        <span>{compact ? `${euro0(o.realiseHT)} / ${euro0(o.objectifHT)} HT` : (reste ?? "")}</span>
        <span>
          {euro0(o.realiseTTC)} / {euro0(prixTTCDepuisHT(o.objectifHT, 20))} TTC
        </span>
      </div>
      {compact && reste && <p className="mt-0.5 text-xs text-muted-foreground">{reste}</p>}
    </div>
  );
}

/** Objectifs de la semaine et du mois (Paramètres › Objectifs) : rouge jusqu'à 40 %, orange de 40 à 70 %, vert ensuite. */
export function CarteObjectifs({ semaine, mois, joursRestants, parametres, compact = false }: { semaine: Objectif; mois: Objectif; joursRestants: number; parametres: boolean; /** Bloc étroit (ligne de 4 blocs). */ compact?: boolean }) {
  const resteMois = mois.objectifHT !== null && mois.realiseHT < mois.objectifHT ? `Il reste ${euro0(mois.objectifHT - mois.realiseHT)} HT en ${joursRestants} jour${joursRestants > 1 ? "s" : ""}` : mois.objectifHT !== null ? "Objectif atteint" : undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Objectifs</CardTitle>
        {parametres && (
          <CardAction>
            <Link href="/parametres?onglet=objectifs" className="text-sm text-link hover:underline">
              Paramètres › Objectifs
            </Link>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        <BarreObjectif titre="Cette semaine" o={semaine} compact={compact} />
        <BarreObjectif titre="Ce mois-ci" o={mois} reste={resteMois} compact={compact} />
      </CardContent>
    </Card>
  );
}

const LIBELLES: Record<TypeRepartition, string> = { PIECE: "Pièces", MAIN_OEUVRE: "Main d'œuvre", FORFAIT: "Forfaits", FRAIS_DIVERS: "Frais divers" };
const COULEURS: Record<TypeRepartition, string> = { PIECE: "#2563eb", MAIN_OEUVRE: "#16a34a", FORFAIT: "#f59e0b", FRAIS_DIVERS: "#a855f7" };

/** Camembert (anneau) de la répartition du chiffre d'affaires HT du mois. */
export function CarteRepartition({ repartition, libelleMois, compact = false }: { repartition: { type: TypeRepartition; ht: number }[]; libelleMois: string; compact?: boolean }) {
  const total = repartition.reduce((s, r) => s + Math.max(0, r.ht), 0);
  const R = 15.9155; // circonférence 100
  // Segments de l'anneau : part en % et départ (cumul des parts précédentes).
  const positifs = repartition.filter((r) => r.ht > 0).map((r) => ({ ...r, part: (r.ht / total) * 100 }));
  const segments = positifs.map((r, i) => ({ ...r, depart: positifs.slice(0, i).reduce((s, x) => s + x.part, 0) }));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{compact ? <>Répartition du CA</> : <>Répartition du chiffre d&apos;affaires · {libelleMois}</>}</CardTitle>
      </CardHeader>
      <CardContent>
        {total <= 0 ? (
          <p className="text-sm text-muted-foreground">Aucune facture émise ce mois-ci.</p>
        ) : (
          <div className={cn("flex flex-wrap items-center", compact ? "gap-3" : "gap-6")}>
            <svg width={compact ? 110 : 170} height={compact ? 110 : 170} viewBox="0 0 42 42" role="img" aria-label={`Chiffre d'affaires du mois : ${eur(total)} HT`}>
              <circle cx="21" cy="21" r={R} fill="none" stroke="var(--muted)" strokeWidth="6" />
              {segments.map((r) => (
                <circle key={r.type} cx="21" cy="21" r={R} fill="none" stroke={COULEURS[r.type]} strokeWidth="6" strokeDasharray={`${r.part} ${100 - r.part}`} strokeDashoffset={25 - r.depart} />
              ))}
              <text x="21" y="21" textAnchor="middle" fontSize="4.2" fontWeight="700" fill="currentColor">
                {euro0(total)}
              </text>
              <text x="21" y="26" textAnchor="middle" fontSize="2.8" fill="var(--muted-foreground)">
                HT
              </text>
            </svg>
            <ul className="space-y-1.5 text-sm">
              {repartition.map((r) => (
                <li key={r.type} className="flex items-center gap-2">
                  <span className="size-3 rounded-sm" style={{ background: COULEURS[r.type] }} aria-hidden />
                  {compact ? (
                    <span title={euro0(r.ht)}>
                      {LIBELLES[r.type]} <b className="tabular-nums">{total > 0 ? Math.round((Math.max(0, r.ht) / total) * 100) : 0} %</b>
                    </span>
                  ) : (
                    <>
                      {LIBELLES[r.type]} · <b className="tabular-nums">{euro0(r.ht)}</b> <span className="text-muted-foreground">({total > 0 ? Math.round((Math.max(0, r.ht) / total) * 100) : 0} %)</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Histogramme du chiffre d'affaires HT par semaine du mois, avec la ligne de l'objectif de la semaine. */
export function CarteSemaines({ semaines, objectifSemaineHT, libelleMois, compact = false }: { semaines: SemaineCA[]; objectifSemaineHT: number | null; libelleMois: string; compact?: boolean }) {
  const W = compact ? 400 : 1000;
  const H = compact ? 150 : 190;
  const base = compact ? 122 : 160;
  const haut = compact ? 34 : 40;
  const max = Math.max(1, ...semaines.map((s) => s.ht), objectifSemaineHT ?? 0);
  const y = (v: number) => base - (v / max) * (base - haut);
  const pas = W / semaines.length;
  const larg = Math.min(130, pas * 0.55);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{compact ? "CA par semaine (HT)" : `Chiffre d'affaires par semaine (HT)${objectifSemaineHT !== null ? " — ligne : objectif de la semaine" : ""}`}</CardTitle>
        <CardAction>
          <span className="text-sm text-muted-foreground">{libelleMois}</span>
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className={cn("h-auto w-full", !compact && "min-w-[560px]")} fontSize={compact ? 11 : 12} role="img" aria-label="Chiffre d'affaires par semaine">
            <line x1="0" y1={base} x2={W} y2={base} stroke="var(--border)" />
            {semaines.map((s, i) => {
              const cx = pas * i + pas / 2;
              const h = Math.max(2, base - y(s.ht));
              return (
                <g key={s.libelle}>
                  <rect x={cx - larg / 2} y={base - h} width={larg} height={h} rx="4" fill={s.enCours ? "#93c5fd" : "#2563eb"} />
                  <text x={cx} y={base - h - 6} textAnchor="middle" fontWeight="700" fill="currentColor" fontSize={compact ? 10 : undefined}>
                    {compact && s.ht >= 1000 ? `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(s.ht / 1000)} k€` : euro0(s.ht)}
                  </text>
                  <text x={cx} y={base + 18} textAnchor="middle" fill="var(--muted-foreground)">
                    <title>{s.libelle}</title>
                    {compact ? s.libelle.split(" · ")[0] : `${s.libelle}${s.enCours ? " · en cours" : ""}`}
                  </text>
                </g>
              );
            })}
            {objectifSemaineHT !== null && objectifSemaineHT > 0 && (
              <g>
                <line x1="0" y1={y(objectifSemaineHT)} x2={W} y2={y(objectifSemaineHT)} stroke="#dc2626" strokeDasharray="6 4" />
                <text x={W - 4} y={y(objectifSemaineHT) - 6} textAnchor="end" fill="#dc2626">
                  objectif {euro0(objectifSemaineHT)}
                </text>
              </g>
            )}
          </svg>
        </div>
      </CardContent>
    </Card>
  );
}
