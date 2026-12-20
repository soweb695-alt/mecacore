import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { listerSorties } from "@/lib/services/sorties";

const dateHeure = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(d);

/** Historique des sorties pour le garage : date, pièce, quantité, motif, OR, auteur. */
export function SortiesListe({ items, liens = true }: { items: Awaited<ReturnType<typeof listerSorties>>["items"]; /** Liens vers la pièce et l'OR (bureau). */ liens?: boolean }) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">Aucune sortie enregistrée.</p>;
  return (
    <Table aria-label="Sorties pour le garage">
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Pièce</TableHead>
          <TableHead className="text-right">Qté</TableHead>
          <TableHead>Motif</TableHead>
          <TableHead>OR</TableHead>
          <TableHead>Par</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((s) => (
          <TableRow key={s.id}>
            <TableCell className="whitespace-nowrap tabular-nums">{dateHeure(s.createdAt)}</TableCell>
            <TableCell>
              {liens ? (
                <Link href={`/stock/${s.piece.id}`} className="hover:underline">
                  <b className="font-mono">{s.piece.reference}</b> · {s.piece.nom}
                </Link>
              ) : (
                <>
                  <b className="font-mono">{s.piece.reference}</b> · {s.piece.nom}
                </>
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">{s.quantite}</TableCell>
            <TableCell className="text-muted-foreground">{s.motif ?? "–"}</TableCell>
            <TableCell>
              {s.ordre ? (
                <Link href={`/ordres-reparation/${s.ordre.id}`} className="text-link hover:underline">
                  {s.ordre.numero}
                </Link>
              ) : (
                <span className="text-muted-foreground">Garage</span>
              )}
            </TableCell>
            <TableCell>{[s.user.firstName, s.user.lastName].filter(Boolean).join(" ")}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
