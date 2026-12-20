"use client";

import { AlertTriangle, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";

const dateHeure = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

/** Badge « Devis modifié » sur l'OR : le Magasin a changé le devis après sa validation ; l'atelier confirme l'avoir vu. */
export function DevisModifie({ ordreId, le, peutConfirmer }: { ordreId: string; le: string; peutConfirmer: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-bg px-4 py-3 text-warning">
      <AlertTriangle className="size-5 shrink-0" aria-hidden />
      <p className="flex-1 text-sm">
        <b>Devis modifié</b> le {dateHeure(le)} : vérifiez les travaux et les pièces ci-dessous.
      </p>
      {peutConfirmer && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            try {
              await api(`/api/ordres-reparation/${ordreId}/devis-vu`, "POST");
              router.refresh();
            } finally {
              setPending(false);
            }
          }}
        >
          <Check aria-hidden />
          J&apos;ai vu
        </Button>
      )}
    </div>
  );
}
