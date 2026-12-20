"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ClientCree } from "@/components/clients/client-form";
import { Field } from "@/components/forms/field";
import { useParametres } from "@/components/parametres-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/client-api";
import { clientSchema } from "@/lib/validators/client";

/**
 * Nouveau client en quelques secondes (rendez-vous, facture, devis) : particulier (prénom, nom) ou professionnel
 * (société), téléphone et e-mail facultatifs. Le reste (adresse, SIRET, conditions de paiement…) se complète plus
 * tard sur la fiche client.
 */
export function ClientRapideForm({ onSaved, onCancel, onComplet }: { onSaved: (c: ClientCree) => void; onCancel: () => void; /** Lien « Formulaire complet » (devis). */ onComplet?: () => void }) {
  const { delaiPaiementDefaut } = useParametres();
  const [type, setType] = useState<"PARTICULIER" | "PRO">("PARTICULIER");
  const [v, setV] = useState({ firstName: "", lastName: "", companyName: "", phone: "", email: "" });
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // formulaire affiché au-dessus d'un autre formulaire (rendez-vous)
    const payload = {
      type,
      firstName: type === "PARTICULIER" ? v.firstName : "",
      lastName: type === "PARTICULIER" ? v.lastName : "",
      companyName: type === "PRO" ? v.companyName : "",
      phone: v.phone,
      email: v.email,
      siret: "",
      tvaNumber: "",
      address: "",
      paymentTerms: delaiPaiementDefaut,
      creditLimit: 0,
      discountRate: 0,
      marketingOptIn: false,
    };
    const parsed = clientSchema.safeParse(payload);
    if (!parsed.success) {
      setErreurs(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErreurs({});
    setPending(true);
    try {
      const c = await api<ClientCree>("/api/clients", "POST", parsed.data);
      toast.success("Client créé");
      onSaved(c);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <Field label="Type de client" htmlFor="cr-type">
        <NativeSelect id="cr-type" value={type} onChange={(e) => setType(e.target.value as "PARTICULIER" | "PRO")}>
          <option value="PARTICULIER">Particulier</option>
          <option value="PRO">Professionnel</option>
        </NativeSelect>
      </Field>
      {type === "PARTICULIER" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prénom" htmlFor="cr-prenom" error={erreurs.firstName}>
            <Input id="cr-prenom" autoComplete="off" value={v.firstName} onChange={set("firstName")} />
          </Field>
          <Field label="Nom" htmlFor="cr-nom" error={erreurs.lastName}>
            <Input id="cr-nom" autoComplete="off" value={v.lastName} onChange={set("lastName")} aria-invalid={!!erreurs.lastName} />
          </Field>
        </div>
      ) : (
        <Field label="Société" htmlFor="cr-societe" error={erreurs.companyName}>
          <Input id="cr-societe" autoComplete="off" value={v.companyName} onChange={set("companyName")} aria-invalid={!!erreurs.companyName} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Téléphone" htmlFor="cr-tel" error={erreurs.phone}>
          <Input id="cr-tel" type="tel" autoComplete="off" value={v.phone} onChange={set("phone")} aria-invalid={!!erreurs.phone} />
        </Field>
        <Field label="E-mail (facultatif)" htmlFor="cr-email" error={erreurs.email}>
          <Input id="cr-email" type="email" autoComplete="off" value={v.email} onChange={set("email")} aria-invalid={!!erreurs.email} />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">Adresse, SIRET et conditions de paiement se complètent plus tard sur la fiche du client.</p>
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onComplet && (
          <button type="button" className="mr-auto text-sm text-link hover:underline" onClick={onComplet}>
            Formulaire complet
          </button>
        )}
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          Créer le client
        </Button>
      </div>
    </form>
  );
}
