import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Plus, UserPlus } from "lucide-react";
import { CarteObjectifs, CarteRepartition, CarteSemaines } from "@/components/dashboard/objectifs";
import { PageHeader } from "@/components/page-header";
import { Planning } from "@/components/rdv/planning";
import { RappelsAEnvoyer } from "@/components/rdv/rappels-a-envoyer";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { dansJours, dateLongueFR, eur, heureFR } from "@/lib/format";
import { can, canSeeMargins } from "@/lib/permissions";
import { COOKIE_VUE_TABLEAU, type VueTableau } from "@/lib/planning-tableau";
import { analyser } from "@/lib/services/analyse";
import { rafraichirStatuts } from "@/lib/services/factures";
import { tableauObjectifs } from "@/lib/services/objectifs";
import { chargerPlanning } from "@/lib/services/planning";
import { rappelsAEnvoyer } from "@/lib/services/rappels";
import { requireUser } from "@/lib/session";
import { ajouterJoursStr, jourParis, lundiDe } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tableau de bord" };

/**
 * Tableau de bord : le bandeau des chiffres du mois ; sur une ligne, les objectifs, la répartition du chiffre d'affaires,
 * le chiffre d'affaires par semaine et les rappels à envoyer ; puis le planning. Pièces à commander, éléments à traiter
 * et ordres de réparation sont dans leurs menus (avec leurs compteurs).
 */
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
  const voitRappels = can(user, "create", "message");

  const [objectifs, analyse, orEnCours, orAttente, impayes, planning, rappels] = await Promise.all([
    tableauObjectifs(),
    analyser("mois"),
    db.ordreReparation.count({ where: { statut: { in: ["SIGNE", "EN_COURS"] } } }),
    db.ordreReparation.count({ where: { statut: "EN_ATTENTE_SIGNATURE" } }),
    db.facture.findMany({ where: { statut: "IMPAYEE" }, select: { totalTTC: true, montantPaye: true } }),
    can(user, "read", "rdv") ? chargerPlanning(user, duPlanning, auPlanning) : Promise.resolve(null),
    // Rappels de rendez-vous : jamais envoyés automatiquement, validés ici.
    voitRappels ? rappelsAEnvoyer() : Promise.resolve([]),
  ]);
  const totalImpaye = impayes.reduce((s, f) => s + Number(f.totalTTC) - Number(f.montantPaye), 0);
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

      {/* Sur une ligne (ordinateur) : objectifs, répartition, chiffre d'affaires par semaine, rappels à envoyer. */}
      <div className={cn("mb-4 grid items-stretch gap-4 md:grid-cols-2", voitRappels ? "xl:grid-cols-[1fr_1fr_1.3fr_1fr]" : "xl:grid-cols-[1fr_1fr_1.3fr]")}>
        <CarteObjectifs compact semaine={objectifs.semaine} mois={objectifs.mois} joursRestants={objectifs.joursRestants} parametres={can(user, "update", "parametre")} />
        <CarteRepartition compact repartition={objectifs.repartition} libelleMois={objectifs.libelleMois} />
        <CarteSemaines compact semaines={objectifs.semaines} objectifSemaineHT={objectifs.objectifSemaineHT} libelleMois={objectifs.libelleMois} />
        {voitRappels && (
          <Card>
            <CardHeader>
              <CardTitle>Rappels à envoyer</CardTitle>
            </CardHeader>
            <CardContent>
              <RappelsAEnvoyer rappels={rappels.map((r) => ({ ...r, quand: `${dateLongueFR(r.debut)} à ${heureFR(r.debut)}`, debut: undefined }))} />
            </CardContent>
          </Card>
        )}
      </div>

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
    </>
  );
}
