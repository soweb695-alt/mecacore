"use client";

import { DataTable, type PaginationServeur } from "@/components/data-table/data-table";
import { colonneActions, colonnesDevis, colonneSuivi, type DevisRow } from "@/components/devis/columns";

export function DevisTable({ rows, serveur, suivi = false }: { rows: DevisRow[]; serveur: PaginationServeur; /** Colonne « Suivi » (page Devis). */ suivi?: boolean }) {
  const colonnes = suivi ? [...colonnesDevis.slice(0, -1), colonneSuivi, ...colonnesDevis.slice(-1), colonneActions] : colonnesDevis;
  return <DataTable libelle="Devis" columns={colonnes} data={rows} getRowId={(d) => d.id} serveur={serveur} vide="Aucun devis. Créez le premier avec « Nouveau devis »." />;
}
