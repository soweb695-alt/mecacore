"use client";

import Link from "next/link";
import { EnTete } from "@/components/data-table/data-table";
import type { Colonnes } from "@/components/data-table/data-table-features";
import { LABELS, StatusBadge, TONE_DEVIS } from "@/components/status-badge";
import { DevisLigneActions } from "@/components/devis/devis-ligne-actions";
import { dateFR, eur } from "@/lib/format";

export interface DevisRow {
  id: string;
  numero: string;
  client: string;
  vehicule: string | null;
  date: string;
  statut: keyof typeof LABELS.statutDevis;
  totalTTC: number;
  /** Suivi (onglets de la page Devis) : « Sans réponse depuis 5 j », « RDV demain 10:00 »… */
  suivi?: { texte: string; ton: "danger" | "warn" | "ok" | "info" | "neutral" }[];
  /** Brouillon supprimable par l'utilisateur (menu ⋯). */
  supprimable?: boolean;
}

const TONS_SUIVI = { danger: "bg-destructive/10 text-destructive", warn: "bg-warning-bg text-warning", ok: "bg-success-bg text-success", info: "bg-info-bg text-info", neutral: "bg-muted text-muted-foreground" } as const;

/** Menu ⋯ (page Devis) : Ouvrir ; Supprimer pour un brouillon. */
export const colonneActions: Colonnes<DevisRow>[number] = {
  id: "actions",
  enableSorting: false,
  enableGlobalFilter: false,
  header: () => <span className="sr-only">Actions</span>,
  cell: ({ row }) => (
    <div className="flex justify-end">
      <DevisLigneActions id={row.original.id} numero={row.original.numero} brouillon={row.original.statut === "BROUILLON" && !!row.original.supprimable} />
    </div>
  ),
};

/** Colonne « Suivi » : pastilles de couleur (rouge urgent, orange bientôt, vert rendez-vous, gris information). */
export const colonneSuivi: Colonnes<DevisRow>[number] = {
  id: "suivi",
  enableSorting: false,
  header: "Suivi",
  cell: ({ row }) => (
    <div className="flex flex-wrap gap-1">
      {(row.original.suivi ?? []).map((s, i) => (
        <span key={i} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${TONS_SUIVI[s.ton]}`}>
          {s.texte}
        </span>
      ))}
    </div>
  ),
};

export const colonnesDevis: Colonnes<DevisRow> = [
  {
    accessorKey: "numero",
    header: (ctx) => <EnTete ctx={ctx} titre="N°" />,
    cell: ({ row }) => (
      <Link href={`/devis/${row.original.id}`} className="font-medium hover:underline">
        {row.original.numero}
      </Link>
    ),
  },
  { accessorKey: "client", header: (ctx) => <EnTete ctx={ctx} titre="Client" /> },
  { accessorKey: "vehicule", enableSorting: false, header: "Véhicule", cell: ({ row }) => row.original.vehicule ?? "Vente de pièces" },
  { accessorKey: "date", header: (ctx) => <EnTete ctx={ctx} titre="Date" />, cell: ({ row }) => dateFR(row.original.date) },
  { accessorKey: "statut", header: (ctx) => <EnTete ctx={ctx} titre="Statut" />, cell: ({ row }) => <StatusBadge tone={TONE_DEVIS[row.original.statut]}>{LABELS.statutDevis[row.original.statut]}</StatusBadge> },
  { accessorKey: "totalTTC", header: (ctx) => <EnTete ctx={ctx} titre="Total TTC" align="right" />, cell: ({ row }) => <div className="text-right tabular-nums">{eur(row.original.totalTTC)}</div> },
];
