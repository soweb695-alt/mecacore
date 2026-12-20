import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { SortieForm } from "@/components/stock/sortie-form";
import { SortiesListe } from "@/components/stock/sorties-liste";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listerSorties } from "@/lib/services/sorties";
import { requirePage } from "@/lib/session";

export const metadata: Metadata = { title: "Sortie de pièces" };

/** Atelier : sortie de pièces pour le garage (consommables), sans prix, et ses dernières sorties. */
export default async function SortiePiecesPage() {
  const user = await requirePage("create", "sortie");
  const r = await listerSorties(user, 1);
  return (
    <>
      <PageHeader title="Sortie de pièces" description="Pièce prise pour le garage (nettoyant freins, consommables…) : le stock baisse, rien n'est facturé." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Nouvelle sortie</CardTitle>
          </CardHeader>
          <CardContent>
            <SortieForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mes dernières sorties</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <SortiesListe items={r.items} liens={user.role !== "MECANICIEN"} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
