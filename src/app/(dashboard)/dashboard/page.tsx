import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Plus, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { OrdresTable } from "@/components/or/columns";
import { Planning } from "@/components/rdv/planning";
import { libelleLivraison } from "@/lib/livraison";
import { COOKIE_VUE_TABLEAU, type VueTableau } from "@/lib/planning-tableau";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { dansJours, dateLongueFR, eur, heureFR, joursDepuis, nomClient } from "@/lib/format";
import { can, canSeeMargins } from "@/lib/permissions";
import { LIBELLE_ORIGINE, piecesACommander } from "@/lib/services/a-commander";
import { chargerPlanning } from "@/lib/services/planning";
import { tableauObjectifs } from "@/lib/services/objectifs";
import { CarteObjectifs, CarteRepartition, CarteSemaines } from "@/components/dashboard/objectifs";
import { piecesEnAlerte } from "@/lib/services/pieces";
import { rappelsAEnvoyer } from "@/lib/services/rappels";
import { RappelsAEnvoyer } from "@/components/rdv/rappels-a-envoyer";
import { analyser } from "@/lib/services/analyse";
import { rafraichirStatuts } from "@/lib/services/factures";
import { requireUser } from "@/lib/session";
import { ajouterJoursStr, jourParis, lundiDe } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tableau de bord" };

/** Rendez-vous d'une pièce à commander : « Aujourd'hui 09:00 », « Demain 09:00 », « mer. 23/12 14:00 ». */
function quandRdv(debut: Date, aujourdhui: string): { texte: string; ton: string } {
  const jour = jourParis(debut);
  const heure = heureFR(debut);
  if (jour <= ajouterJoursStr(aujourdhui, 1)) return { texte: `${jour === aujourdhui ? "Aujourd'hui" : "Demain"} ${heure}`, ton: "bg-destructive/10 text-destructive" };
  const libelle = `${new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" }).format(debut)} ${heure}`;
  return { texte: libelle, ton: jour <= ajouterJoursStr(aujourdhui, 3) ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground" };
}

/** Colonne « Commande » : commandée avec la livraison prévue, ou encore à commander. */
function etatCommande(c: { numero: string; commandee: boolean; livraison: string | null } | null, aujourdhui: string) {
  if (!c) return <span className="text-muted-foreground">Pas encore commandée</span>;
  if (!c.commandee) return <span className="text-warning">À commander · {c.numero}</span>;
  return <span className="font-medium text-link">Commandée{c.livraison ? ` · livraison ${libelleLivraison(c.livraison, aujourdhui)}` : ""}</span>;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (user.role === "MECANICIEN") redirect("/rendez-vous");
  await rafraichirStatuts();

  const aujourdhui = jourParis();
  // Planning : « 3 jours » à partir du jour choisi ou « Semaine » du lundi au samedi ; dernier choix retenu (cookie).
  const sp = await searchParams;
  const choix = sp.planning ?? (await cookies()).get(COOKIE_VUE_TABLEAU)?.value;
  const vuePlanning: VueTableau = choix === "semaine" ? "week" : "work_week";
  const jourPlanning = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : aujourdhui;
  const [duPlanning, auPlanning] = vuePlanning === "week" ? [lundiDe(jourPlanning), ajouterJoursStr(lundiDe(jourPlanning), 6)] : [jourPlanning, ajouterJoursStr(jourPlanning, 3)];
  const voitPlanning = can(user, "read", "rdv");

  const objectifs = await tableauObjectifs();
  const [analyse, orEnCours, orAttente, impayes, alertesStock, devisEnvoyes, ordres, fichesATraiter] = await Promise.all([
    analyser("mois"),
    db.ordreReparation.count({ where: { statut: { in: ["SIGNE", "EN_COURS"] } } }),
    db.ordreReparation.count({ where: { statut: "EN_ATTENTE_SIGNATURE" } }),
    db.facture.findMany({ where: { statut: "IMPAYEE" }, orderBy: { dateEcheance: "asc" }, include: { client: { select: { type: true, firstName: true, lastName: true, companyName: true } } } }),
    piecesEnAlerte(4),
    db.devis.findMany({ where: { statut: "ENVOYE", updatedAt: { lt: dansJours(-3) } }, orderBy: { updatedAt: "asc" }, take: 3, include: { client: { select: { type: true, firstName: true, lastName: true, companyName: true } } } }),
    db.ordreReparation.findMany({
      where: { statut: { in: ["EN_ATTENTE_SIGNATURE", "SIGNE", "EN_COURS"] } },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { user: { select: { firstName: true } }, fiche: { select: { statut: true } }, devis: { select: { client: { select: { type: true, firstName: true, lastName: true, companyName: true } }, vehicule: { select: { marque: true, modele: true, immatriculation: true } } } } },
    }),
    db.ordreReparation.findMany({
      where: { statut: "A_TRAITER_MAGASIN" },
      orderBy: { updatedAt: "asc" },
      take: 3,
      select: { id: true, numero: true, devis: { select: { facture: { select: { id: true, statut: true } }, vehicule: { select: { marque: true, modele: true, immatriculation: true } } } } },
    }),
  ]);
  // Pièces à commander : d'abord celles qui manquent pour un devis validé, le rendez-vous le plus proche en tête.
  const voitCommandes = can(user, "read", "bonCommande");
  const aCommander = voitCommandes ? await piecesACommander() : { devis: [], autres: [] };
  const planning = voitPlanning ? await chargerPlanning(user, duPlanning, auPlanning) : null;
  // Rappels de rendez-vous du jour : jamais envoyés automatiquement, validés ici.
  const rappels = can(user, "create", "message") ? await rappelsAEnvoyer() : [];
  const totalImpaye = impayes.reduce((s, f) => s + Number(f.totalTTC) - Number(f.montantPaye), 0);
  const nbAlertes = fichesATraiter.length + alertesStock.length + impayes.length + devisEnvoyes.length;
  const marges = canSeeMargins(user);

  const kpis = [
    { l: "Chiffre d'affaires du mois", v: `${eur(objectifs.mois.realiseHT)} HT`, s: `${eur(objectifs.mois.realiseTTC)} TTC · ${analyse.nbFactures} facture${analyse.nbFactures > 1 ? "s" : ""}` },
    ...(marges ? [{ l: "Marge", v: `${analyse.margePct} %`, s: eur(analyse.marge) }] : []),
    { l: "OR en cours", v: String(orEnCours), s: `dont ${orAttente} en attente de signature` },
    { l: "Factures impayées", v: eur(totalImpaye), s: `${impayes.length} facture${impayes.length > 1 ? "s" : ""} échue${impayes.length > 1 ? "s" : ""}`, danger: impayes.length > 0 },
  ];

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description={dateLongueFR(dansJours(0))}
        actions={
          <>
            {can(user, "create", "client") && (
              <Link href="/clients" className={cn(buttonVariants({ variant: "outline" }))}>
                <UserPlus aria-hidden />
                Nouveau client
              </Link>
            )}
            {can(user, "create", "devis") && (
              <Link href="/devis/nouveau" className={cn(buttonVariants())}>
                <Plus aria-hidden />
                Nouveau devis
              </Link>
            )}
          </>
        }
      />
      {/* Chiffres du mois : un seul bandeau de couleur ; les impayés ressortent en rose. */}
      <dl className={cn("mb-6 grid overflow-hidden rounded-xl bg-linear-to-r from-blue-900 to-blue-600 text-white shadow-sm sm:grid-cols-2", kpis.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {kpis.map((k) => (
          <div key={k.l} className="border-white/15 px-5 py-4 not-first:border-t sm:not-first:border-t-0 sm:[&:nth-child(n+3)]:border-t lg:[&:nth-child(n+3)]:border-t-0 lg:not-first:border-l">
            <dt className="text-xs text-white/80">{k.l}</dt>
            <dd className={cn("mt-0.5 text-xl font-bold tabular-nums", k.danger && "text-red-200")}>{k.v}</dd>
            <dd className={cn("text-xs", k.danger ? "text-red-200" : "text-white/75")}>{k.s}</dd>
          </div>
        ))}
      </dl>

      {/* Objectifs (Paramètres › Objectifs), répartition du chiffre d'affaires et chiffre d'affaires par semaine. */}
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <CarteObjectifs semaine={objectifs.semaine} mois={objectifs.mois} joursRestants={objectifs.joursRestants} parametres={can(user, "update", "parametre")} />
        <CarteRepartition repartition={objectifs.repartition} libelleMois={objectifs.libelleMois} />
      </div>
      <div className="mb-4">
        <CarteSemaines semaines={objectifs.semaines} objectifSemaineHT={objectifs.objectifSemaineHT} libelleMois={objectifs.libelleMois} />
      </div>

      {voitCommandes && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>Pièces à commander</CardTitle>
            <CardAction>
              <Link href="/pieces-livraisons?onglet=commander" className="text-sm text-link hover:underline">
                Voir toutes les pièces à commander →
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-5">
            {aCommander.devis.length === 0 && aCommander.autres.length === 0 && <p className="text-sm text-muted-foreground">Aucune pièce à commander.</p>}
            {aCommander.devis.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-destructive">Pour des devis validés — en premier</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground">
                        <th className="py-1.5 pr-3 font-medium">Pièce</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Manque</th>
                        <th className="py-1.5 pr-3 font-medium">Devis</th>
                        <th className="py-1.5 pr-3 font-medium">Client · véhicule</th>
                        <th className="py-1.5 pr-3 font-medium">Rendez-vous</th>
                        <th className="py-1.5 font-medium">Commande</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {aCommander.devis.map((p) => {
                        const q = p.rdv ? quandRdv(p.rdv.debut, aujourdhui) : null;
                        return (
                          <tr key={p.pieceId} className="align-top">
                            <td className="py-2 pr-3">
                              <Link href={`/stock/${p.pieceId}`} className="hover:underline">
                                <b className="font-mono">{p.reference}</b> {p.nom}
                              </Link>
                            </td>
                            <td className="py-2 pr-3 text-right font-semibold tabular-nums">{p.quantite}</td>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              <Link href={`/devis/${p.devis.id}`} className="text-link hover:underline">
                                {p.devis.numero}
                              </Link>
                              {p.autresDevis > 0 && <span className="text-xs text-muted-foreground"> +{p.autresDevis}</span>}
                            </td>
                            <td className="py-2 pr-3">{[p.client, p.vehicule].filter(Boolean).join(" · ")}</td>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              {q ? <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", q.ton)}>{q.texte}</span> : <span className="text-muted-foreground">Pas de rendez-vous</span>}
                            </td>
                            <td className="py-2 whitespace-nowrap">{etatCommande(p.commande, aujourdhui)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {aCommander.autres.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-warning">Autres pièces à commander</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground">
                        <th className="py-1.5 pr-3 font-medium">Pièce</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Quantité</th>
                        <th className="py-1.5 pr-3 font-medium">Origine</th>
                        <th className="py-1.5 font-medium">Commande</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {aCommander.autres.map((p) => (
                        <tr key={p.pieceId}>
                          <td className="py-2 pr-3">
                            <Link href={`/stock/${p.pieceId}`} className="hover:underline">
                              <b className="font-mono">{p.reference}</b> {p.nom}
                            </Link>
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{p.quantite}</td>
                          <td className="py-2 pr-3">{LIBELLE_ORIGINE[p.origine]}</td>
                          <td className="py-2 whitespace-nowrap">{etatCommande(p.commande, aujourdhui)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </CardContent>
        </Card>
      )}

      {planning && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>Planning</CardTitle>
            <CardAction>
              <Link href="/rendez-vous" className="text-sm text-link hover:underline">
                Ouvrir le planning →
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            <Planning
              contexte="tableau"
              vue={vuePlanning}
              jour={jourPlanning}
              events={planning.events}
              couleurs={planning.couleurs}
              collaborateurs={planning.collaborateurs}
              peutModifier={can(user, "create", "rdv")}
              peutEnvoyer={can(user, "create", "message")}
            />
          </CardContent>
        </Card>
      )}

      <Card className="mb-4">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>À traiter</CardTitle>
          {nbAlertes > 0 && <span className="text-sm tabular-nums text-muted-foreground">{nbAlertes}</span>}
        </CardHeader>
        <CardContent className="divide-y">
          {nbAlertes === 0 && <p className="py-3 text-sm text-muted-foreground">Rien à signaler.</p>}
          {fichesATraiter.map((o) => (
            <div key={o.id} className="flex items-center gap-3 py-2.5">
              <span className="w-16 shrink-0 text-xs text-muted-foreground">Atelier</span>
              <div className="flex-1">
                <div className="text-sm font-medium">{o.numero} à traiter par le Magasin</div>
                <div className="text-xs text-muted-foreground">
                  {o.devis.vehicule ? `${o.devis.vehicule.marque} ${o.devis.vehicule.modele} · ${o.devis.vehicule.immatriculation}` : "Véhicule"} · terminé par l&apos;atelier
                </div>
              </div>
              <Link href={o.devis.facture?.statut === "BROUILLON" ? `/factures/${o.devis.facture.id}` : `/ordres-reparation/${o.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                {o.devis.facture?.statut === "BROUILLON" ? "Finaliser la facture" : "Ouvrir l'OR"}
              </Link>
            </div>
          ))}
          {alertesStock.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-2.5">
              <span className="w-16 shrink-0 text-xs text-warning">Stock</span>
              <div className="flex-1">
                <div className="text-sm font-medium">{p.nom}</div>
                <div className="text-xs text-muted-foreground">
                  Stock : {p.stock} · seuil d&apos;alerte : {p.seuilAlerte}
                </div>
              </div>
              <Link href={`/stock/${p.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Voir le stock
              </Link>
            </div>
          ))}
          {impayes.slice(0, 3).map((f) => (
            <div key={f.id} className="flex items-center gap-3 py-2.5">
              <span className="w-16 shrink-0 text-xs text-destructive">Impayé</span>
              <div className="flex-1">
                <div className="text-sm font-medium">
                  {f.numero} · {nomClient(f.client)}
                </div>
                <div className="text-xs text-muted-foreground">
                  Échue depuis {Math.max(1, joursDepuis(f.dateEcheance))} jours · {eur(Number(f.totalTTC) - Number(f.montantPaye))} restants
                </div>
              </div>
              <Link href={`/factures/${f.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Ouvrir
              </Link>
            </div>
          ))}
          {devisEnvoyes.map((d) => (
            <div key={d.id} className="flex items-center gap-3 py-2.5">
              <span className="w-16 shrink-0 text-xs text-muted-foreground">Devis</span>
              <div className="flex-1">
                <div className="text-sm font-medium">
                  {d.numero} · {nomClient(d.client)}
                </div>
                <div className="text-xs text-muted-foreground">Envoyé sans réponse depuis plus de 3 jours</div>
              </div>
              <Link href={`/devis/${d.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Relancer
              </Link>
            </div>
          ))}
        </CardContent>
      </Card>

      {can(user, "create", "message") && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>Rappels de rendez-vous à envoyer</CardTitle>
          </CardHeader>
          <CardContent>
            <RappelsAEnvoyer
              rappels={rappels.map((r) => ({ ...r, quand: `${dateLongueFR(r.debut)} à ${heureFR(r.debut)}`, debut: undefined }))}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Ordres de réparation en cours</CardTitle>
          <Link href="/ordres-reparation" className="text-sm text-link hover:underline">
            Tout voir
          </Link>
        </CardHeader>
        <CardContent>
          <OrdresTable
            compact
            magasin={false}
            rows={ordres.map((o) => ({
              id: o.id,
              numero: o.numero,
              vehicule: o.devis.vehicule ? `${o.devis.vehicule.marque} ${o.devis.vehicule.modele} · ${o.devis.vehicule.immatriculation}` : null,
              client: nomClient(o.devis.client),
              technicien: o.user?.firstName ?? null,
              statut: o.statut,
              fiche: o.fiche ? (o.fiche.statut === "TRANSMISE" || o.fiche.statut === "TRAITEE" ? o.fiche.statut : "EN_COURS") : null,
            devisModifie: !!o.devisModifieLe,
              date: o.createdAt.toISOString(),
              kilometrage: o.kilometrage,
            }))}
          />
        </CardContent>
      </Card>
    </>
  );
}
