"use client";

import { ArrowRightLeft, Loader2, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { ClientCree } from "@/components/clients/client-form";
import { ClientRapideForm } from "@/components/clients/client-rapide-form";
import { ModifierClientButton } from "@/components/clients/modifier-client-button";
import { SearchPicker } from "@/components/devis/search-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/client-api";

export interface ProprietaireLigne {
  clientId: string;
  nom: string;
  telephone: string | null;
  depuis: string;
  jusquAu: string | null;
}

interface ClientHit {
  id: string;
  type: "PARTICULIER" | "PRO";
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
}

const nomHit = (c: ClientHit) => (c.type === "PRO" && c.companyName ? c.companyName : [c.firstName, c.lastName].filter(Boolean).join(" "));
const date = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short" }).format(new Date(iso));

/**
 * Propriétaires du véhicule : actuels (plusieurs possibles) et anciens. Ajouter un co-propriétaire, en retirer un,
 * ou « Changer de propriétaire » (véhicule vendu : les actuels passent dans l'historique).
 */
export function ProprietairesVehicule({ vehiculeId, proprietaires, peutModifier, peutModifierClient }: { vehiculeId: string; proprietaires: ProprietaireLigne[]; peutModifier: boolean; peutModifierClient: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ajout" | "changement" | null>(null);
  const [nouveau, setNouveau] = useState(false);
  const [choix, setChoix] = useState<{ id: string; nom: string }[]>([]);
  const [pending, setPending] = useState(false);
  const actuels = proprietaires.filter((p) => !p.jusquAu);
  const anciens = proprietaires.filter((p) => p.jusquAu);
  const fetchClients = useCallback(async (q: string) => (await api<{ items: ClientHit[] }>(`/api/clients?q=${encodeURIComponent(q)}`, "GET")).items, []);

  async function appel(method: "POST" | "PUT" | "DELETE", body: unknown, ok: string) {
    setPending(true);
    try {
      await api(`/api/vehicules/${vehiculeId}/proprietaires`, method, body);
      toast.success(ok);
      setMode(null);
      setChoix([]);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  const ajouterChoix = (c: { id: string; nom: string }) => setChoix((l) => (l.some((x) => x.id === c.id) ? l : [...l, c]));

  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Propriétaires actuels</p>
        {actuels.length === 0 && <p className="text-muted-foreground">Aucun propriétaire.</p>}
        <ul className="divide-y">
          {actuels.map((p) => (
            <li key={p.clientId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <Link href={`/clients/${p.clientId}`} className="font-medium hover:underline">
                  {p.nom}
                </Link>
                {p.telephone && <span className="text-muted-foreground"> · {p.telephone}</span>}
                <span className="block text-xs text-muted-foreground">depuis le {date(p.depuis)}</span>
              </span>
              <span className="flex gap-1">
                {peutModifierClient && <ModifierClientButton clientId={p.clientId} size="xs" />}
                {peutModifier && (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => window.confirm(`Retirer ${p.nom} des propriétaires ? Il restera dans l'historique.`) && appel("DELETE", { clientId: p.clientId }, "Propriétaire retiré")}
                  >
                    <UserMinus aria-hidden />
                    Retirer
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {peutModifier && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setMode("ajout")}>
              <UserPlus aria-hidden />
              Ajouter un propriétaire
            </Button>
            <Button size="sm" variant="outline" onClick={() => setMode("changement")}>
              <ArrowRightLeft aria-hidden />
              Changer de propriétaire
            </Button>
          </div>
        )}
      </div>

      {anciens.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Anciens propriétaires</p>
          <ul className="space-y-1">
            {anciens.map((p) => (
              <li key={`${p.clientId}-${p.jusquAu}`} className="flex flex-wrap justify-between gap-2">
                <Link href={`/clients/${p.clientId}`} className="hover:underline">
                  {p.nom}
                </Link>
                <span className="text-xs text-muted-foreground">
                  du {date(p.depuis)} au {date(p.jusquAu!)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog
        open={mode !== null}
        onOpenChange={(o) => {
          if (!o) {
            setMode(null);
            setChoix([]);
            setNouveau(false);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{mode === "changement" ? "Changer de propriétaire" : "Ajouter un propriétaire"}</DialogTitle>
            <DialogDescription>
              {mode === "changement"
                ? "Véhicule vendu : les propriétaires actuels passent dans l'historique (ils gardent leurs devis et factures), les clients choisis deviennent propriétaires."
                : "Le client choisi devient propriétaire en plus des propriétaires actuels."}
            </DialogDescription>
          </DialogHeader>
          {nouveau ? (
            <ClientRapideForm
              onCancel={() => setNouveau(false)}
              onSaved={(c: ClientCree) => {
                setNouveau(false);
                if (mode === "ajout") void appel("POST", { clientId: c.id }, "Propriétaire ajouté");
                else ajouterChoix({ id: c.id, nom: c.nom });
              }}
            />
          ) : (
            <div className="space-y-3">
              {mode === "changement" && choix.length > 0 && (
                <ul className="space-y-1">
                  {choix.map((c) => (
                    <li key={c.id} className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
                      <span className="font-medium">{c.nom}</span>
                      <button type="button" className="text-xs text-link hover:underline" onClick={() => setChoix((l) => l.filter((x) => x.id !== c.id))}>
                        Retirer
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <SearchPicker<ClientHit>
                    label="Rechercher un client"
                    placeholder={mode === "changement" ? "Nouveau propriétaire (nom, téléphone…)" : "Rechercher un client…"}
                    fetcher={fetchClients}
                    getKey={(c) => c.id}
                    renderItem={nomHit}
                    onPick={(c) => (mode === "ajout" ? void appel("POST", { clientId: c.id }, "Propriétaire ajouté") : ajouterChoix({ id: c.id, nom: nomHit(c) }))}
                  />
                </div>
                <Button type="button" variant="outline" onClick={() => setNouveau(true)}>
                  <UserPlus aria-hidden />
                  Nouveau client
                </Button>
              </div>
              {mode === "changement" && (
                <div className="flex justify-end">
                  <Button disabled={pending || choix.length === 0} onClick={() => appel("PUT", { clientIds: choix.map((c) => c.id) }, "Propriétaire changé")}>
                    {pending && <Loader2 className="animate-spin" aria-hidden />}
                    Valider le changement
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
