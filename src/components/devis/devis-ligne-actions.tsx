"use client";

import { ExternalLink, MoreHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/client-api";

/** Menu ⋯ d'un devis dans la liste : Ouvrir ; Supprimer pour un brouillon (avec confirmation). */
export function DevisLigneActions({ id, numero, brouillon }: { id: string; numero: string; brouillon: boolean }) {
  const router = useRouter();
  const [confirmer, setConfirmer] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions ${numero}`} className={buttonVariants({ variant: "ghost", size: "icon-sm" })}>
          <MoreHorizontal aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-48">
          <DropdownMenuItem onClick={() => router.push(`/devis/${id}`)}>
            <ExternalLink aria-hidden />
            Ouvrir
          </DropdownMenuItem>
          {brouillon && (
            <DropdownMenuItem variant="destructive" onClick={() => setConfirmer(true)}>
              <Trash2 aria-hidden />
              Supprimer le brouillon
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmer}
        onOpenChange={setConfirmer}
        title={`Supprimer le brouillon ${numero} ?`}
        description="Le brouillon est supprimé définitivement (son numéro n'est pas réutilisé). S'il venait d'un devis à traiter, la demande revient dans « À traiter »."
        confirmer="Supprimer"
        destructive
        onConfirm={async () => {
          try {
            await api(`/api/devis/${id}`, "DELETE");
            toast.success("Brouillon supprimé");
            router.refresh();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
            throw e;
          }
        }}
      />
    </>
  );
}
