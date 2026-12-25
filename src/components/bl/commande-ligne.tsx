"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { libelleLivraison } from "@/lib/livraison";
import { ajouterJoursStr, jourParis } from "@/lib/time";

export interface LigneCommande {
  id: string;
  reference: string;
  nom: string;
  quantite: number;
  quantiteRecue: number;
  /** Livraison prévue (YYYY-MM-DD) si la pièce est commandée. */
  livraison: string | null;
  commandee: boolean;
}

/** Une pièce d'une commande : statut (à commander / commandée / reçue) et menu « Commander » (J, J+1, date libre). */
export function CommandeLigne({ bonCommandeId, ligne, edit }: { bonCommandeId: string; ligne: LigneCommande; edit: boolean }) {
  const router = useRouter();
  const [dateLibre, setDateLibre] = useState(false);
  const [jour, setJour] = useState(() => ajouterJoursStr(jourParis(), 2));
  const [pending, setPending] = useState(false);
  const recue = ligne.quantiteRecue >= ligne.quantite;

  async function commander(livraison: string) {
    setPending(true);
    try {
      await api(`/api/bons-commande/${bonCommandeId}/lignes/${ligne.id}/commande`, "POST", { livraison });
      toast.success(`${ligne.reference} commandée · livraison ${libelleLivraison(livraison)}`);
      setDateLibre(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-0.5 text-sm">
      <span>
        <b className="font-mono text-xs">{ligne.reference}</b> {ligne.nom} × {ligne.quantite}
      </span>
      {recue ? (
        <StatusBadge tone="ok">Reçue</StatusBadge>
      ) : ligne.commandee ? (
        <StatusBadge tone="info">Commandée{ligne.livraison ? ` · livraison ${libelleLivraison(ligne.livraison)}` : ""}</StatusBadge>
      ) : (
        <StatusBadge tone="warn">À commander</StatusBadge>
      )}
      {ligne.quantiteRecue > 0 && !recue && <span className="text-xs text-muted-foreground">({ligne.quantiteRecue} reçue{ligne.quantiteRecue > 1 ? "s" : ""})</span>}
      {edit && !recue && !ligne.commandee && (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`Commander ${ligne.reference}`} disabled={pending} className={buttonVariants({ size: "xs" })}>
            Commander
            <ChevronDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-auto min-w-56">
            <DropdownMenuItem onClick={() => commander(jourParis())}>Commandée — livraison J (aujourd&apos;hui)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => commander(ajouterJoursStr(jourParis(), 1))}>Commandée — livraison J+1</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setDateLibre(true)}>Commandée — date libre…</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Dialog open={dateLibre} onOpenChange={setDateLibre}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Commander {ligne.reference}</DialogTitle>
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
    </div>
  );
}
