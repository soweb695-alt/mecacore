"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { libelleLivraison } from "@/lib/livraison";
import { ajouterJoursStr, jourParis } from "@/lib/time";

export interface PieceACommanderRow {
  id: string;
  bonCommandeId: string;
  numero: string;
  automatique: boolean;
  fournisseur: string;
  pieceId: string;
  reference: string;
  nom: string;
  /** Quantité restant à recevoir. */
  quantite: number;
  commandee: boolean;
  /** YYYY-MM-DD */
  livraison: string | null;
}

/** Menu « Statut » d'une pièce : Commandée (J, J+1, date libre) ; Pièce reçue (stock +, la pièce quitte la liste). */
function MenuStatut({ l }: { l: PieceACommanderRow }) {
  const router = useRouter();
  const [dateLibre, setDateLibre] = useState(false);
  const [jour, setJour] = useState(() => ajouterJoursStr(jourParis(), 2));
  const [pending, setPending] = useState(false);
  const base = `/api/bons-commande/${l.bonCommandeId}/lignes/${l.id}`;

  async function appel(url: string, method: "POST" | "DELETE", body: unknown, ok: string) {
    setPending(true);
    try {
      await api(url, method, body);
      toast.success(ok);
      setDateLibre(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }
  const commander = (livraison: string) => appel(`${base}/commande`, "POST", { livraison }, `${l.reference} commandée · livraison ${libelleLivraison(livraison)}`);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Statut ${l.reference}`} disabled={pending} className={buttonVariants({ size: "sm" })}>
          Statut
          <ChevronDown aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Pièce commandée</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => commander(jourParis())}>Commandée — livraison J (aujourd&apos;hui)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => commander(ajouterJoursStr(jourParis(), 1))}>Commandée — livraison J+1</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setDateLibre(true)}>Commandée — date libre…</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => appel(`${base}/reception`, "POST", undefined, `${l.reference} reçue : ${l.quantite} en stock`)}>
            <span>
              <b>Pièce reçue</b> <span className="text-xs text-muted-foreground">(stock +{l.quantite}, la pièce quitte la liste)</span>
            </span>
          </DropdownMenuItem>
          {!l.commandee && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => appel(base, "DELETE", undefined, `${l.reference} retirée des pièces à commander`)}>
                Retirer de la liste (pas encore commandée)
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={dateLibre} onOpenChange={setDateLibre}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Commander {l.reference}</DialogTitle>
            <DialogDescription>Date de livraison prévue par le fournisseur.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (jour) void commander(jour);
            }}
          >
            <Input type="date" aria-label="Livraison prévue" value={jour} min={jourParis()} onChange={(e) => setJour(e.target.value)} required />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDateLibre(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={pending || !jour}>
                Commandée
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Pièces à commander : une ligne par pièce, avec son statut et le menu « Statut ». */
export function PiecesACommanderTable({ rows, edit }: { rows: PieceACommanderRow[]; edit: boolean }) {
  if (rows.length === 0) return <p className="px-3 py-6 text-center text-sm text-muted-foreground">Aucune pièce à commander. Les pièces qui atteignent leur seuil d&apos;alerte y sont ajoutées automatiquement.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Pièce</th>
            <th className="px-3 py-2 text-right font-medium">Qté</th>
            <th className="px-3 py-2 font-medium">Fournisseur</th>
            <th className="px-3 py-2 font-medium">Commande</th>
            <th className="px-3 py-2 font-medium">Statut</th>
            <th className="px-3 py-2 font-medium">Livraison prévue</th>
            <th className="px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((l) => (
            <tr key={l.id}>
              <td className="px-3 py-2.5">
                <Link href={`/stock/${l.pieceId}`} className="hover:underline">
                  <b className="font-mono text-xs">{l.reference}</b> {l.nom}
                </Link>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{l.quantite}</td>
              <td className="px-3 py-2.5">{l.fournisseur}</td>
              <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                {l.numero}
                {l.automatique && (
                  <StatusBadge tone="warn" className="ml-1.5">
                    Automatique
                  </StatusBadge>
                )}
              </td>
              <td className="px-3 py-2.5">{l.commandee ? <StatusBadge tone="info">Commandée</StatusBadge> : <StatusBadge tone="warn">À commander</StatusBadge>}</td>
              <td className="px-3 py-2.5 whitespace-nowrap">{l.livraison ? libelleLivraison(l.livraison).replace(/^./, (c) => c.toUpperCase()) : <span className="text-muted-foreground">—</span>}</td>
              <td className="px-3 py-2.5 text-right">{edit && <MenuStatut l={l} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
