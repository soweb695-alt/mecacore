import type { Metadata } from "next";
import Link from "next/link";
import { ImprimerPreparation } from "@/components/bl/imprimer-preparation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { heureFR } from "@/lib/format";
import { piecesAPreparer, type APreparer } from "@/lib/services/a-preparer";
import { requirePage } from "@/lib/session";
import { ajouterJoursStr, jourParis } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pièces à préparer" };

/** « Demain 09:00 » (rouge : aujourd'hui ou demain), « mer. 23/12 » (orange : dans les 3 jours), sinon gris. */
function quand(d: Date | null, avecHeure: boolean, aujourdhui: string) {
  if (!d) return { texte: "Sans date", ton: "bg-muted text-muted-foreground" };
  const jour = jourParis(d);
  const heure = avecHeure ? ` ${heureFR(d)}` : "";
  if (jour < aujourdhui) return { texte: `En retard${heure}`, ton: "bg-destructive/10 text-destructive" };
  if (jour <= ajouterJoursStr(aujourdhui, 1)) return { texte: `${jour === aujourdhui ? "Aujourd'hui" : "Demain"}${heure}`, ton: "bg-destructive/10 text-destructive" };
  const libelle = `${new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" }).format(d)}${heure}`;
  return { texte: libelle, ton: jour <= ajouterJoursStr(aujourdhui, 3) ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground" };
}

function Colonne({ titre, lignes, type, aujourdhui }: { titre: string; lignes: APreparer[]; type: "OR" | "BL"; aujourdhui: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {titre} <span className="ml-1 rounded-full bg-muted px-2 text-xs font-bold tabular-nums">{lignes.length}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y">
        {lignes.length === 0 && <p className="py-3 text-sm text-muted-foreground">Rien à préparer.</p>}
        {lignes.map((l) => {
          const q = quand(l.pour, type === "OR", aujourdhui);
          const manque = l.pieces.reduce((s, p) => s + p.manque, 0);
          return (
            <div key={l.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
              <span className={cn("mt-0.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", q.ton)}>{q.texte}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {[l.client, l.vehicule].filter(Boolean).join(" · ")}{" "}
                  <Link href={type === "OR" ? `/ordres-reparation/${l.id}` : "/bons-livraison"} className="text-xs font-normal text-link hover:underline">
                    {l.numero}
                  </Link>
                </div>
                <div className="text-muted-foreground">
                  {l.pieces.map((p, i) => (
                    <span key={i}>
                      {i > 0 && ", "}
                      {p.reference ? <b className="font-mono text-xs text-foreground">{p.reference}</b> : null} {p.nom} ×{p.quantite}
                    </span>
                  ))}
                </div>
                {manque > 0 && <span className="mt-1 inline-block rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">{manque} manque{manque > 1 ? "nt" : ""} au stock</span>}
                {l.imprimeLe && <span className="mt-1 block text-xs text-muted-foreground">Imprimé le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }).format(l.imprimeLe)} · disparaît 2 jours après</span>}
              </div>
              <ImprimerPreparation type={type} id={l.id} />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export default async function PiecesAPreparerPage() {
  await requirePage("read", "bonLivraison");
  const { mecanique, vente } = await piecesAPreparer();
  const aujourdhui = jourParis();
  return (
    <>
      <PageHeader title="Pièces à préparer" description="À gauche pour l'atelier (imprimer l'OR), à droite pour les clients qui viennent chercher leurs pièces (imprimer le BL). Une ligne imprimée disparaît 2 jours après." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Colonne titre="Mécanique (rendez-vous)" lignes={mecanique} type="OR" aujourdhui={aujourdhui} />
        <Colonne titre="Vente de pièces (remise au client)" lignes={vente} type="BL" aujourdhui={aujourdhui} />
      </div>
    </>
  );
}
