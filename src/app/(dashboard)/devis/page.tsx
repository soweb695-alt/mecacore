import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import {
  DemandesDevisTable,
  NouvelleDemandeButton,
} from "@/components/devis/demandes-devis";
import { DevisTable } from "@/components/devis/devis-table";
import { LABELS } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Prisma } from "@/generated/prisma/client";
import { filtreClient } from "@/lib/client-search";
import { db } from "@/lib/db";
import { dateFR, heureFR, nomClient } from "@/lib/format";
import { can } from "@/lib/permissions";
import { listerDemandesATraiter } from "@/lib/services/demandes-devis";
import { suiviDevis } from "@/lib/services/suivi-devis";
import { requirePage } from "@/lib/session";
import { jourParis } from "@/lib/time";
import { lireTri } from "@/lib/tri";
import { cn } from "@/lib/utils";
import { devisListQuery } from "@/lib/validators/devis";

export const metadata: Metadata = { title: "Devis" };
const TAILLE = 20;

/** Onglets : les devis à traiter (demandes notées), puis un onglet par statut, puis tous les devis. */
const ONGLETS = [
  {
    cle: "a-traiter",
    titre: "À traiter",
    statut: null,
    ton: "bg-warning-bg text-warning",
  },
  {
    cle: "brouillons",
    titre: "Brouillons",
    statut: "BROUILLON",
    ton: "bg-muted text-muted-foreground",
  },
  {
    cle: "envoyes",
    titre: "Envoyés",
    statut: "ENVOYE",
    ton: "bg-info-bg text-info",
  },
  {
    cle: "valides",
    titre: "Validés",
    statut: "VALIDE",
    ton: "bg-success-bg text-success",
  },
  { cle: "tous", titre: "Tous", statut: null, ton: "" },
] as const;
type Onglet = (typeof ONGLETS)[number]["cle"];

export default async function DevisPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requirePage("read", "devis");
  const sp = await searchParams;
  const onglet: Onglet = ONGLETS.some((o) => o.cle === sp.onglet)
    ? (sp.onglet as Onglet)
    : "a-traiter";
  const statutOnglet = ONGLETS.find((o) => o.cle === onglet)?.statut ?? null;
  const parsed = devisListQuery.safeParse({
    q: sp.q || undefined,
    statut: (statutOnglet ?? sp.statut) || undefined,
    page: sp.page ?? 1,
  });
  const query = parsed.success ? parsed.data : { page: 1 };
  const where: Prisma.DevisWhereInput = {
    ...(query.statut ? { statut: query.statut } : {}),
    ...(query.q
      ? {
          OR: [
            { numero: { contains: query.q, mode: "insensitive" } },
            { client: filtreClient(query.q) },
            {
              vehicule: {
                immatriculation: { contains: query.q, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };
  const tri = lireTri<Prisma.DevisOrderByWithRelationInput[]>(
    sp,
    {
      numero: (o) => [{ numero: o }],
      client: (o) => [
        { client: { lastName: o } },
        { client: { companyName: o } },
      ],
      date: (o) => [{ dateCreation: o }],
      statut: (o) => [{ statut: o }, { dateCreation: "desc" }],
      totalTTC: (o) => [{ totalTTC: o }],
    },
    [{ dateCreation: "desc" }],
  );
  const [total, items, demandes, nbBrouillons, nbEnvoyes, nbValides] =
    await Promise.all([
      db.devis.count({ where }),
      db.devis.findMany({
        where,
        orderBy: tri.orderBy,
        skip: (query.page - 1) * TAILLE,
        take: TAILLE,
        include: {
          client: {
            select: {
              type: true,
              firstName: true,
              lastName: true,
              companyName: true,
            },
          },
          vehicule: {
            select: { immatriculation: true, marque: true, modele: true },
          },
        },
      }),
      listerDemandesATraiter(),
      db.devis.count({ where: { statut: "BROUILLON" } }),
      db.devis.count({ where: { statut: "ENVOYE" } }),
      db.devis.count({ where: { statut: "VALIDE" } }),
    ]);
  const suivis =
    onglet === "a-traiter"
      ? new Map()
      : await suiviDevis(items.map((d) => d.id));
  const compteurs: Record<Onglet, number | null> = {
    "a-traiter": demandes.length,
    brouillons: nbBrouillons,
    envoyes: nbEnvoyes,
    valides: nbValides,
    tous: null,
  };
  const aujourdhui = jourParis();

  return (
    <>
      <PageHeader
        title="Devis"
        description="Les devis à faire, puis chaque étape : brouillon, envoyé, validé."
        actions={
          can(user, "create", "devis") && (
            <>
              <NouvelleDemandeButton />
              <Link href="/devis/nouveau" className={cn(buttonVariants())}>
                <Plus aria-hidden />
                Nouveau devis
              </Link>
            </>
          )
        }
      />
      <nav
        aria-label="Étapes des devis"
        className="mb-4 flex gap-1 overflow-x-auto border-b"
      >
        {ONGLETS.map((o) => (
          <Link
            key={o.cle}
            href={`/devis?onglet=${o.cle}`}
            aria-current={o.cle === onglet ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium",
              o.cle === onglet
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {o.titre}
            {compteurs[o.cle] !== null && (
              <span
                className={cn(
                  "ml-1.5 min-w-6 rounded-full px-1.5 text-center text-xs font-bold tabular-nums",
                  o.ton,
                )}
              >
                {compteurs[o.cle]}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {onglet === "a-traiter" ? (
        <Card className="p-2">
          <DemandesDevisTable
            rows={demandes.map((d) => ({
              id: d.id,
              texte: d.texte,
              clientId: d.client?.id ?? null,
              clientNom: d.client ? nomClient(d.client) : null,
              telephone: d.client?.phone ?? null,
              vehiculeId: d.vehicule?.id ?? null,
              vehicule: d.vehicule
                ? `${d.vehicule.marque} ${d.vehicule.modele} · ${d.vehicule.immatriculation}`
                : null,
              le:
                jourParis(d.createdAt) === aujourdhui
                  ? `Aujourd'hui ${heureFR(d.createdAt)}`
                  : dateFR(d.createdAt),
              par: d.user.firstName,
            }))}
          />
        </Card>
      ) : (
        <>
          <form method="get" className="mb-4 flex flex-wrap gap-2.5">
            <input type="hidden" name="onglet" value={onglet} />
            <Input
              name="q"
              defaultValue={sp.q}
              placeholder="N° de devis, prénom, nom, plaque…"
              aria-label="Rechercher un devis"
              className="w-80"
              maxLength={100}
            />
            {onglet === "tous" && (
              <NativeSelect
                name="statut"
                defaultValue={sp.statut ?? ""}
                aria-label="Statut"
                className="w-44"
              >
                <option value="">Tous les statuts</option>
                {Object.entries(LABELS.statutDevis).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </NativeSelect>
            )}
            <Button type="submit" variant="outline">
              Filtrer
            </Button>
          </form>
          <Card className="p-2">
            <DevisTable
              suivi
              serveur={{
                page: query.page,
                pages: Math.max(1, Math.ceil(total / TAILLE)),
                total,
                tri: tri.tri,
                ordre: tri.ordre,
              }}
              rows={items.map((d) => ({
                id: d.id,
                numero: d.numero,
                client: nomClient(d.client),
                vehicule: d.vehicule
                  ? `${d.vehicule.marque} ${d.vehicule.modele} · ${d.vehicule.immatriculation}`
                  : null,
                date: d.dateCreation.toISOString(),
                statut: d.statut,
                totalTTC: Number(d.totalTTC),
                suivi: suivis.get(d.id) ?? [],
              supprimable: can(user, "update", "devis"),
              }))}
            />
          </Card>
        </>
      )}
    </>
  );
}
