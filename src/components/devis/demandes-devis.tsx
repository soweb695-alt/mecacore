"use client";

import { ClipboardPlus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemandeDevisForm, type DemandeInitial } from "@/components/devis/demande-devis-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/utils";

export interface DemandeRow {
  id: string;
  texte: string;
  clientId: string | null;
  clientNom: string | null;
  telephone: string | null;
  vehiculeId: string | null;
  vehicule: string | null;
  /** « Aujourd'hui 09:12 », « 21/12/2026 » */
  le: string;
  par: string;
}

function FenetreDemande({ initial, ouvert, onClose }: { initial?: DemandeInitial; ouvert: boolean; onClose: () => void }) {
  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{initial?.id ? "Modifier le devis à traiter" : "Nouveau devis à traiter"}</DialogTitle>
          <DialogDescription>Notez la demande du client ; vous ferez le devis plus tard depuis l&apos;onglet « À traiter ».</DialogDescription>
        </DialogHeader>
        {ouvert && <DemandeDevisForm key={initial?.id ?? "nouvelle"} initial={initial} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

/** Bouton « + Devis à traiter » de la page Devis. */
export function NouvelleDemandeButton() {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOuvert(true)}>
        <ClipboardPlus aria-hidden />
        Devis à traiter
      </Button>
      <FenetreDemande ouvert={ouvert} onClose={() => setOuvert(false)} />
    </>
  );
}

/** Onglet « À traiter » : les demandes à transformer en devis, les plus anciennes d'abord. */
export function DemandesDevisTable({ rows }: { rows: DemandeRow[] }) {
  const router = useRouter();
  const [edition, setEdition] = useState<DemandeInitial | null>(null);

  async function supprimer(d: DemandeRow) {
    if (!window.confirm("Supprimer ce devis à traiter ?")) return;
    try {
      await api(`/api/demandes-devis/${d.id}`, "DELETE");
      toast.success("Devis à traiter supprimé");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    }
  }

  if (rows.length === 0) return <p className="px-3 py-6 text-center text-sm text-muted-foreground">Aucun devis à traiter. Notez une demande avec « Devis à traiter ».</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">Demande</th>
            <th className="px-3 py-2 font-medium">Client</th>
            <th className="px-3 py-2 font-medium">Véhicule</th>
            <th className="px-3 py-2 font-medium">Notée le</th>
            <th className="px-3 py-2 font-medium">Par</th>
            <th className="px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((d) => (
            <tr key={d.id}>
              <td className="max-w-80 px-3 py-2.5 font-medium">{d.texte}</td>
              <td className="px-3 py-2.5">{d.clientNom ? [d.clientNom, d.telephone].filter(Boolean).join(" · ") : <span className="text-muted-foreground">—</span>}</td>
              <td className="px-3 py-2.5">{d.vehicule ?? <span className="text-muted-foreground">—</span>}</td>
              <td className="whitespace-nowrap px-3 py-2.5">{d.le}</td>
              <td className="px-3 py-2.5">{d.par}</td>
              <td className="px-3 py-2.5">
                <div className="flex justify-end gap-1.5">
                  <Link href={`/devis/nouveau?demande=${d.id}`} className={cn(buttonVariants({ size: "sm" }))}>
                    Faire le devis
                  </Link>
                  <DropdownMenu>
                    <DropdownMenuTrigger aria-label="Autres actions" className={buttonVariants({ variant: "ghost", size: "icon-sm" })}>
                      <MoreHorizontal aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-auto min-w-40">
                      <DropdownMenuItem onClick={() => setEdition({ id: d.id, texte: d.texte, clientId: d.clientId ?? undefined, clientNom: d.clientNom ?? undefined, vehiculeId: d.vehiculeId ?? undefined })}>
                        <Pencil aria-hidden />
                        Modifier
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => supprimer(d)}>
                        <Trash2 aria-hidden />
                        Supprimer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <FenetreDemande initial={edition ?? undefined} ouvert={!!edition} onClose={() => setEdition(null)} />
    </div>
  );
}
