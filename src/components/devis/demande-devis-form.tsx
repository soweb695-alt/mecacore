"use client";

import { Car, Loader2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ClientRapideForm } from "@/components/clients/client-rapide-form";
import { VehiculeForm } from "@/components/clients/vehicule-form";
import { SearchPicker } from "@/components/devis/search-picker";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { demandeDevisSchema } from "@/lib/validators/demande-devis";

interface ClientHit {
  id: string;
  type: "PARTICULIER" | "PRO";
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
}

export interface DemandeInitial {
  id?: string;
  texte?: string;
  clientId?: string;
  clientNom?: string;
  vehiculeId?: string;
}

const nom = (c: ClientHit) => (c.type === "PRO" && c.companyName ? c.companyName : [c.firstName, c.lastName].filter(Boolean).join(" "));

/** Devis à traiter : comme le rendez-vous rapide, un texte suffit ; client et véhicule facultatifs, créables sur place. */
export function DemandeDevisForm({ initial = {}, onDone }: { initial?: DemandeInitial; onDone: () => void }) {
  const router = useRouter();
  const [texte, setTexte] = useState(initial.texte ?? "");
  const [client, setClient] = useState(initial.clientId ? { id: initial.clientId, nom: initial.clientNom ?? "" } : null);
  const [vehicules, setVehicules] = useState<{ id: string; label: string }[]>([]);
  const [vehiculeId, setVehiculeId] = useState(initial.vehiculeId ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ajout, setAjout] = useState<"client" | "vehicule" | null>(null);

  const clientId = client?.id;
  useEffect(() => {
    if (!clientId) return;
    let annule = false;
    api<{ id: string; immatriculation: string; marque: string; modele: string }[]>(`/api/vehicules?clientId=${clientId}`, "GET")
      .then((v) => !annule && setVehicules(v.map((x) => ({ id: x.id, label: `${x.marque} ${x.modele} · ${x.immatriculation}` }))))
      .catch(() => !annule && setVehicules([]));
    return () => {
      annule = true;
    };
  }, [clientId]);

  const fetchClients = useCallback(async (q: string) => (await api<{ items: ClientHit[] }>(`/api/clients?q=${encodeURIComponent(q)}`, "GET")).items, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    const parsed = demandeDevisSchema.safeParse({ texte, clientId: client?.id ?? null, vehiculeId: vehiculeId || null });
    if (!parsed.success) return setErreur(parsed.error.issues[0]?.message ?? "Demande invalide");
    setPending(true);
    try {
      if (initial.id) await api(`/api/demandes-devis/${initial.id}`, "PUT", parsed.data);
      else await api("/api/demandes-devis", "POST", parsed.data);
      toast.success(initial.id ? "Devis à traiter modifié" : "Devis à traiter enregistré");
      onDone();
      router.refresh();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  if (ajout === "client") {
    return (
      <div className="space-y-3">
        <p className="text-sm font-medium">Nouveau client</p>
        <ClientRapideForm
          onCancel={() => setAjout(null)}
          onSaved={(c) => {
            setClient({ id: c.id, nom: c.nom });
            setVehicules([]);
            setVehiculeId("");
            setAjout(null);
          }}
        />
      </div>
    );
  }
  if (ajout === "vehicule" && client) {
    return (
      <div className="space-y-3">
        <p className="text-sm font-medium">Nouveau véhicule de {client.nom}</p>
        <VehiculeForm
          clientId={client.id}
          clientNom={client.nom}
          onCancel={() => setAjout(null)}
          onSaved={(v) => {
            setVehicules((vs) => [...vs.filter((x) => x.id !== v.id), { id: v.id, label: `${v.marque} ${v.modele} · ${v.immatriculation}` }]);
            setVehiculeId(v.id);
            setAjout(null);
          }}
        />
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Demande" htmlFor="demande-texte" hint="Notez ce que veut le client ; vous ferez le devis plus tard. Client et véhicule sont facultatifs.">
        <Textarea id="demande-texte" value={texte} maxLength={500} rows={3} onChange={(e) => setTexte(e.target.value)} placeholder="ex. « M. Petit, 4 pneus 205/55 R16, rappeler avant midi »" />
      </Field>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Client (facultatif)</span>
        {client && (
          <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
            <span className="font-medium">{client.nom}</span>
            <button
              type="button"
              className="text-xs text-link hover:underline"
              onClick={() => {
                setClient(null);
                setVehicules([]);
                setVehiculeId("");
              }}
            >
              Retirer
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SearchPicker<ClientHit>
              label="Rechercher un client"
              placeholder={client ? "Changer de client…" : "Rechercher un client…"}
              fetcher={fetchClients}
              getKey={(c) => c.id}
              renderItem={(c) => nom(c)}
              onPick={(c) => {
                setClient({ id: c.id, nom: nom(c) });
                setVehiculeId("");
              }}
            />
          </div>
          <Button type="button" variant="outline" onClick={() => setAjout("client")}>
            <UserPlus aria-hidden />
            Nouveau client
          </Button>
        </div>
      </div>
      <div className="space-y-1.5">
        <Field label="Véhicule (facultatif)" htmlFor="demande-vehicule">
          <NativeSelect id="demande-vehicule" value={vehiculeId} onChange={(e) => setVehiculeId(e.target.value)} disabled={!client}>
            <option value="">{client ? (vehicules.length ? "Aucun / sélectionner…" : "Aucun véhicule enregistré") : "Choisissez d'abord un client"}</option>
            {vehicules.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="button" variant="outline" size="sm" disabled={!client} title={client ? undefined : "Choisissez d'abord un client"} onClick={() => setAjout("vehicule")}>
          <Car aria-hidden />
          Nouveau véhicule
        </Button>
      </div>
      {erreur && (
        <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
          {erreur}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
