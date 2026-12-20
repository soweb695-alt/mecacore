import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { OrdresTable } from "@/components/or/columns";
import { LABELS, StatusBadge, TONE_RDV } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { dansJours, dateFR, dateLongueFR, eur, heureFR, joursDepuis, nomClient } from "@/lib/format";
import { can, canSeeMargins } from "@/lib/permissions";
import { piecesACommander } from "@/lib/services/a-commander";
import { piecesEnAlerte } from "@/lib/services/pieces";
import { rappelsAEnvoyer } from "@/lib/services/rappels";
import { RappelsAEnvoyer } from "@/components/rdv/rappels-a-envoyer";
import { analyser } from "@/lib/services/analyse";
import { rafraichirStatuts } from "@/lib/services/factures";
import { requireUser } from "@/lib/session";
import { jourParis, parisVersUtc, ajouterJoursStr } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.role === "MECANICIEN") redirect("/rendez-vous");
  await rafraichirStatuts();

  const aujourdhui = jourParis();
  const [analyse, orEnCours, orAttente, impayes, alertesStock, devisEnvoyes, rdvs, ordres, fichesATraiter] = await Promise.all([
    analyser("mois"),
    db.ordreReparation.count({ where: { statut: { in: ["SIGNE", "EN_COURS"] } } }),
    db.ordreReparation.count({ where: { statut: "EN_ATTENTE_SIGNATURE" } }),
    db.facture.findMany({ where: { statut: "IMPAYEE" }, orderBy: { dateEcheance: "asc" }, include: { client: { select: { type: true, firstName: true, lastName: true, companyName: true } } } }),
    piecesEnAlerte(4),
    db.devis.findMany({ where: { statut: "ENVOYE", updatedAt: { lt: dansJours(-3) } }, orderBy: { updatedAt: "asc" }, take: 3, include: { client: { select: { type: true, firstName: true, lastName: true, companyName: true } } } }),
    db.rendezVous.findMany({
      where: { debut: { gte: parisVersUtc(`${aujourdhui}T00:00`), lt: parisVersUtc(`${ajouterJoursStr(aujourdhui, 1)}T00:00`) }, statut: { in: ["PLANIFIE", "CONFIRME"] } },
      orderBy: { debut: "asc" },
      include: { client: { select: { type: true, firstName: true, lastName: true, companyName: true } }, vehicule: { select: { marque: true, modele: true } } },
    }),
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
  // Pièces à commander : d'abord celles qui manquent pour un client, avec le prochain rendez-vous concerné.
  const aCommander = can(user, "read", "bonCommande") ? await piecesACommander() : { manquantes: [], autres: [] };
  // Rappels de rendez-vous du jour : jamais envoyés automatiquement, validés ici.
  const rappels = can(user, "create", "message") ? await rappelsAEnvoyer() : [];
  const totalImpaye = impayes.reduce((s, f) => s + Number(f.totalTTC) - Number(f.montantPaye), 0);
  const nbAlertes = fichesATraiter.length + alertesStock.length + impayes.length + devisEnvoyes.length;
  const marges = canSeeMargins(user);

  const kpis = [
    { l: "Chiffre d'affaires du mois", v: eur(analyse.caHT), s: `${analyse.nbFactures} facture${analyse.nbFactures > 1 ? "s" : ""} HT` },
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
      {/* Chiffres du jour en une ligne : la taille et l'espace hiérarchisent, la couleur ne sert qu'aux impayés. */}
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3 border-b pb-4 text-sm">
        {kpis.map((k) => (
          <div key={k.l}>
            <dt className="text-muted-foreground">{k.l}</dt>
            <dd className={cn("text-base font-semibold tabular-nums", k.danger && "text-destructive")}>
              {k.v} <span className={cn("text-xs font-normal", k.danger ? "text-destructive" : "text-muted-foreground")}>{k.s}</span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mb-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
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
        <Card>
          <CardHeader>
            <CardTitle>Rendez-vous du jour</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {rdvs.length === 0 && <p className="py-3 text-sm text-muted-foreground">Aucun rendez-vous aujourd&apos;hui.</p>}
            {rdvs.map((r) => (
              <div key={r.id} className="flex items-center gap-3 py-2.5">
                <span className="w-12 text-sm font-semibold tabular-nums">{heureFR(r.debut)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.vehicule ? `${r.vehicule.marque} ${r.vehicule.modele}` : r.client ? nomClient(r.client) : (r.motif ?? "Rendez-vous")}</div>
                  <div className="truncate text-xs text-muted-foreground">{[r.vehicule && r.client ? nomClient(r.client) : null, r.vehicule || r.client ? r.motif : null].filter(Boolean).join(" · ")}</div>
                </div>
                <StatusBadge tone={TONE_RDV[r.statut]}>{LABELS.statutRdv[r.statut]}</StatusBadge>
              </div>
            ))}
            <div className="pt-3">
              <Link href="/rendez-vous" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Ouvrir le planning
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {(aCommander.manquantes.length > 0 || aCommander.autres.length > 0) && (
        <Card className="mb-4">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Pièces à commander</CardTitle>
            <Link href="/bons-livraison" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              Ouvrir les Pièces à commander
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { titre: "Manquantes pour un client (stock négatif)", lignes: aCommander.manquantes, ton: "text-destructive", libelle: "il en manque" },
              { titre: "Autres pièces à commander", lignes: aCommander.autres, ton: "text-muted-foreground", libelle: "à recevoir" },
            ]
              .filter((g) => g.lignes.length > 0)
              .map((g) => (
                <section key={g.titre}>
                  <h3 className={cn("mb-1 text-xs font-semibold uppercase tracking-wide", g.ton)}>{g.titre}</h3>
                  <div className="divide-y">
                    {g.lignes.map((p) => (
                      <div key={p.pieceId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                        <Link href={`/stock/${p.pieceId}`} className="min-w-0 flex-1 hover:underline">
                          <b className="font-mono">{p.reference}</b> · {p.nom}
                        </Link>
                        <span className="tabular-nums text-muted-foreground">
                          {g.libelle} : <b className="text-foreground">{p.quantite}</b>
                          {p.commande ? ` · ${p.commande.numero}` : " · pas encore commandée"}
                        </span>
                        <span className={cn("w-full text-xs sm:w-72 sm:text-right", p.rdv ? "font-medium text-warning" : "text-muted-foreground")}>
                          {p.rdv ? `RDV ${dateFR(p.rdv.debut)} à ${heureFR(p.rdv.debut)}${p.rdv.client ? ` · ${p.rdv.client}` : ""}` : "Aucun rendez-vous"}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
          </CardContent>
        </Card>
      )}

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
