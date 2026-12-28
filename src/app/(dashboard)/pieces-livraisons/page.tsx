import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { OngletCommander, OngletLivraisons, OngletPreparer, OngletRetours } from "@/components/pieces-livraisons/onglets";
import { db } from "@/lib/db";
import { can, type Resource } from "@/lib/permissions";
import { compteursMenu } from "@/lib/services/compteurs-menu";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pièces & Livraisons" };

/** Onglets, dans l'ordre demandé : commander, préparer, livrer, récupérer les consignes. */
const ONGLETS = [
  { cle: "commander", titre: "Pièces à commander", resource: "bonCommande", ton: "bg-destructive/10 text-destructive" },
  { cle: "preparer", titre: "Pièces à préparer", resource: "bonLivraison", ton: "bg-warning-bg text-warning" },
  { cle: "livraisons", titre: "Bons de livraison", resource: "bonLivraison", ton: "bg-info-bg text-info" },
  { cle: "retours", titre: "Retours et consignes", resource: "retour", ton: "bg-info-bg text-info" },
] as const satisfies readonly { cle: string; titre: string; resource: Resource; ton: string }[];
type Onglet = (typeof ONGLETS)[number]["cle"];

export default async function PiecesLivraisonsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const visibles = ONGLETS.filter((o) => can(user, "read", o.resource));
  if (visibles.length === 0) notFound();
  const sp = await searchParams;
  const onglet: Onglet = visibles.some((o) => o.cle === sp.onglet) ? (sp.onglet as Onglet) : visibles[0].cle;

  const [compteurs, bls] = await Promise.all([compteursMenu(user), can(user, "read", "bonLivraison") ? db.bonLivraison.count({ where: { statut: { in: ["EN_ATTENTE", "PRETE"] } } }) : 0]);
  const n: Record<Onglet, number> = {
    commander: compteurs["/bons-livraison"]?.n ?? 0,
    preparer: compteurs["/pieces-a-preparer"]?.n ?? 0,
    livraisons: bls,
    retours: compteurs["/retours"]?.n ?? 0,
  };

  return (
    <>
      <PageHeader title="Pièces & Livraisons" description="Commander les pièces, les préparer, les livrer, récupérer les consignes." />
      <nav aria-label="Pièces et livraisons" className="mb-4 flex gap-1 overflow-x-auto border-b">
        {visibles.map((o) => (
          <Link
            key={o.cle}
            href={`/pieces-livraisons?onglet=${o.cle}`}
            aria-current={o.cle === onglet ? "page" : undefined}
            className={cn("-mb-px flex items-center whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium", o.cle === onglet ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {o.titre}
            {n[o.cle] > 0 && <span className={cn("ml-1.5 min-w-6 rounded-full px-1.5 text-center text-xs font-bold tabular-nums", o.ton)}>{n[o.cle]}</span>}
          </Link>
        ))}
      </nav>
      {onglet === "commander" && <OngletCommander user={user} sp={sp} />}
      {onglet === "preparer" && <OngletPreparer />}
      {onglet === "livraisons" && <OngletLivraisons user={user} />}
      {onglet === "retours" && <OngletRetours user={user} sp={sp} />}
    </>
  );
}
