import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SortieButton } from "@/components/stock/sortie-form";
import { SortiesListe } from "@/components/stock/sorties-liste";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { can } from "@/lib/permissions";
import { listerSorties } from "@/lib/services/sorties";
import { requirePage } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Sorties garage" };

/** Stocks › Sorties garage : historique des pièces prises pour le garage (consommables), non facturées. */
export default async function SortiesStockPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePage("read", "sortie");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const r = await listerSorties(user, page);
  const pages = Math.max(1, Math.ceil(r.total / r.parPage));
  return (
    <>
      <PageHeader
        title="Sorties garage"
        description="Pièces prises dans le stock pour le garage (consommables) : non facturées au client."
        actions={
          <>
            <Link href="/stock" className={buttonVariants({ variant: "ghost" })}>
              Retour aux stocks
            </Link>
            {can(user, "create", "sortie") && <SortieButton variant="default" />}
          </>
        }
      />
      <Card>
        <CardContent className="overflow-x-auto pt-4">
          <SortiesListe items={r.items} />
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-sm">
              {page > 1 && (
                <Link href={`/stock/sorties?page=${page - 1}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  Précédent
                </Link>
              )}
              <span className="text-muted-foreground">
                Page {page} / {pages}
              </span>
              {page < pages && (
                <Link href={`/stock/sorties?page=${page + 1}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  Suivant
                </Link>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
