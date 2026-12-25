"use client";

import { Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

/** Imprime l'OR (mécanique) ou le BL (vente de pièces) et le note comme préparé (la ligne disparaît 2 jours après). */
export function ImprimerPreparation({ type, id }: { type: "OR" | "BL"; id: string }) {
  const router = useRouter();
  async function imprimer() {
    // Fenêtre ouverte au clic (sinon le navigateur la bloque), puis impression notée.
    window.open(type === "OR" ? `/api/ordres-reparation/${id}/pdf` : `/api/bons-livraison/${id}/pdf`, "_blank", "noopener");
    try {
      await api("/api/a-preparer", "POST", { type, id });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    }
  }
  return (
    <Button size="sm" onClick={imprimer}>
      <Printer aria-hidden />
      {type === "OR" ? "Imprimer l'OR" : "Imprimer le BL"}
    </Button>
  );
}
