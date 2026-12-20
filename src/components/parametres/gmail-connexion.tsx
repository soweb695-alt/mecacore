"use client";

import { CheckCircle2, Loader2, Mail, Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

/**
 * Envoi des e-mails par le compte Gmail du garage : adresse et mot de passe d'application Google, vérifiés auprès
 * de Google avant l'enregistrement. Le mot de passe n'est jamais réaffiché.
 */
export function GmailConnexion({ adresse }: { adresse: string | null }) {
  const router = useRouter();
  const [modif, setModif] = useState(!adresse);
  const [v, setV] = useState({ adresse: adresse ?? "", motDePasse: "" });
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setPending(true);
    try {
      await api("/api/integrations/email/gmail", "PUT", v);
      toast.success("Compte Gmail vérifié par Google et enregistré : les e-mails partent maintenant de cette adresse.");
      setV((x) => ({ ...x, motDePasse: "" }));
      setModif(false);
      router.refresh();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  async function retirer() {
    if (!window.confirm("Retirer le compte Gmail ? Les e-mails repartiront par Brevo.")) return;
    setPending(true);
    try {
      await api("/api/integrations/email/gmail", "DELETE");
      toast.success("Compte Gmail retiré");
      setModif(true);
      setV({ adresse: "", motDePasse: "" });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-3 text-sm">
      {adresse && !modif ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success/5 px-3 py-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-success" aria-hidden />
            Les e-mails partent de <b>{adresse}</b> (par Gmail).
          </span>
          <span className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setModif(true)} disabled={pending}>
              Modifier
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={retirer} disabled={pending}>
              <Unplug aria-hidden />
              Retirer
            </Button>
          </span>
        </div>
      ) : (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Sur le compte Google de l&apos;adresse, activez la <b>validation en 2 étapes</b> (Compte Google › Sécurité).</li>
            <li>
              Créez un <b>mot de passe d&apos;application</b> :{" "}
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                myaccount.google.com/apppasswords
              </a>{" "}
              (nom : « MecaCore »). Google affiche 16 lettres : copiez-les ci-dessous.
            </li>
            <li>Vos clients verront cette adresse comme expéditeur ; leurs réponses arrivent sur l&apos;e-mail du garage. Limite Google : environ 500 e-mails par jour.</li>
          </ol>
          <form onSubmit={enregistrer} noValidate className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
            <Field label="Adresse Gmail" htmlFor="gmail-adresse">
              <Input id="gmail-adresse" type="email" autoComplete="off" placeholder="garage@gmail.com" value={v.adresse} onChange={(e) => setV((x) => ({ ...x, adresse: e.target.value }))} />
            </Field>
            <Field label="Mot de passe d'application" htmlFor="gmail-mdp">
              <Input id="gmail-mdp" type="password" autoComplete="new-password" placeholder="16 lettres" value={v.motDePasse} onChange={(e) => setV((x) => ({ ...x, motDePasse: e.target.value }))} />
            </Field>
            <Button type="submit" disabled={pending || !v.adresse || !v.motDePasse}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Mail aria-hidden />}
              Vérifier et enregistrer
            </Button>
          </form>
          {adresse && (
            <button type="button" className="text-xs text-link hover:underline" onClick={() => setModif(false)}>
              Annuler la modification
            </button>
          )}
        </>
      )}
      {erreur && (
        <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-destructive">
          {erreur}
        </p>
      )}
    </div>
  );
}
