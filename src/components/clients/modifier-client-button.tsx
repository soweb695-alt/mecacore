"use client";

import { Loader2, UserPen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ClientRapideForm } from "@/components/clients/client-rapide-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/client-api";
import type { ClientInput } from "@/lib/validators/client";

/**
 * « Modifier le client » depuis une autre page (devis, facture, OR, rendez-vous…) : formulaire court, sans quitter
 * la page. `avecAdresse` : sur une facture. `note` : précision affichée dans la fenêtre.
 */
export function ModifierClientButton({ clientId, avecAdresse = false, note, size = "sm" }: { clientId: string; avecAdresse?: boolean; note?: string; size?: "sm" | "xs" }) {
  const router = useRouter();
  const [client, setClient] = useState<{ id: string; valeurs: ClientInput } | null>(null);
  const [chargement, setChargement] = useState(false);

  async function ouvrir() {
    setChargement(true);
    try {
      const c = await api<{ id: string; anonymise: boolean; valeurs: ClientInput }>(`/api/clients/${clientId}`, "GET");
      if (c.anonymise) return void toast.error("Ce client a été anonymisé : il ne peut plus être modifié.");
      setClient({ id: c.id, valeurs: c.valeurs });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Client introuvable");
    } finally {
      setChargement(false);
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" size={size} onClick={ouvrir} disabled={chargement} aria-label="Modifier le client" title="Modifier le client">
        {chargement ? <Loader2 className="animate-spin" aria-hidden /> : <UserPen aria-hidden />}
        Modifier le client
      </Button>
      <Dialog open={!!client} onOpenChange={(o) => !o && setClient(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Modifier le client</DialogTitle>
            <DialogDescription>
              {note ?? "Les modifications s'appliquent partout où ce client apparaît."}{" "}
              <Link href={`/clients/${clientId}`} className="text-link hover:underline">
                Ouvrir la fiche complète
              </Link>
            </DialogDescription>
          </DialogHeader>
          {client && (
            <ClientRapideForm
              client={client}
              avecAdresse={avecAdresse}
              onCancel={() => setClient(null)}
              onSaved={() => {
                setClient(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
