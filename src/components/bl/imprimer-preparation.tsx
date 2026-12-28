"use client";

import { ChevronDown, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/client-api";

/**
 * Menu « Action » de Pièces à préparer : Imprimer l'OR (mécanique) ou le BL (vente de pièces), En cours de préparation,
 * Préparé (une petite fenêtre demande de confirmer ; la ligne quitte alors la liste).
 */
export function ActionPreparation({ type, id, libelle }: { type: "OR" | "BL"; id: string; libelle: string }) {
  const router = useRouter();
  const [confirmer, setConfirmer] = useState(false);

  async function marquer(action: "imprime" | "en-cours" | "prepare", ok?: string) {
    try {
      await api("/api/a-preparer", "POST", { type, id, action });
      if (ok) toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
      throw e;
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Action ${libelle}`} className={buttonVariants({ size: "sm" })}>
          Action
          <ChevronDown aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-52">
          <DropdownMenuItem
            onClick={() => {
              // Fenêtre ouverte au clic (sinon le navigateur la bloque), puis impression notée.
              window.open(type === "OR" ? `/api/ordres-reparation/${id}/pdf` : `/api/bons-livraison/${id}/pdf`, "_blank", "noopener");
              void marquer("imprime").catch(() => {});
            }}
          >
            <Printer aria-hidden />
            {type === "OR" ? "Imprimer l'OR" : "Imprimer le BL"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void marquer("en-cours", "En cours de préparation").catch(() => {})}>En cours de préparation</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setConfirmer(true)}>Préparé</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmer}
        onOpenChange={setConfirmer}
        title="Pièces préparées ?"
        description={`${libelle} : confirmez que toutes les pièces sont prêtes. La ligne quittera la liste des pièces à préparer.`}
        confirmer="Oui, c'est préparé"
        onConfirm={() => marquer("prepare", "Préparation terminée")}
      />
    </>
  );
}
