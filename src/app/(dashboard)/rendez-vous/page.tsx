import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Planning, type VuePlanning } from "@/components/rdv/planning";
import { can } from "@/lib/permissions";
import { chargerPlanning } from "@/lib/services/planning";
import { requirePage } from "@/lib/session";
import { ajouterJoursStr, jourParis, lundiDe } from "@/lib/time";

export const metadata: Metadata = { title: "Rendez-vous" };

const VUES: VuePlanning[] = ["month", "week", "day"];

/** Jours (YYYY-MM-DD, heure de Paris) couverts par la vue affichée : [début, fin[. */
function plage(vue: VuePlanning, jour: string): [string, string] {
  if (vue === "day") return [jour, ajouterJoursStr(jour, 1)];
  if (vue === "week") return [lundiDe(jour), ajouterJoursStr(lundiDe(jour), 7)];
  // Mois : la grille commence le lundi de la semaine du 1er et finit le dimanche de la semaine du dernier jour.
  const premier = `${jour.slice(0, 7)}-01`;
  const dernier = ajouterJoursStr(`${ajouterJoursStr(premier, 31).slice(0, 7)}-01`, -1);
  return [lundiDe(premier), ajouterJoursStr(lundiDe(dernier), 7)];
}

export default async function RendezVousPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePage("read", "rdv");
  const sp = await searchParams;
  // L'atelier ouvre son planning sur la journée ; le bureau sur la semaine.
  const vue = VUES.includes(sp.vue as VuePlanning) ? (sp.vue as VuePlanning) : user.role === "MECANICIEN" ? "day" : "week";
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : jourParis();
  const [du, au] = plage(vue, jour);

  // Un mécanicien ne voit que son propre planning, en lecture seule.
  const { events, couleurs, collaborateurs, seulementMoi } = await chargerPlanning(user, du, au);

  return (
    <>
      <PageHeader title={seulementMoi ? "Mon planning" : "Planning"} description="Rendez-vous de l'atelier, par collaborateur." />
      <Planning
        vue={vue}
        jour={jour}
        events={events}
        couleurs={couleurs}
        peutModifier={can(user, "create", "rdv")}
        peutEnvoyer={can(user, "create", "message")}
        collaborateurs={collaborateurs}
      />
    </>
  );
}
