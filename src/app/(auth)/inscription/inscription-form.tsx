"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { AdresseInput } from "@/components/forms/adresse-input";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inscriptionInvitationSchema, type InscriptionInvitationInput } from "@/lib/validators/garages";

type Champ = Exclude<keyof InscriptionInvitationInput, "jeton">;
const GARAGE: [Champ, string, string?][] = [
  ["nomGarage", "Nom du garage"],
  ["adresse", "Adresse", "N°, rue, code postal, ville"],
  ["telephone", "Téléphone"],
  ["email", "E-mail du garage"],
  ["siret", "SIRET", "14 chiffres"],
  ["tvaNumber", "N° de TVA intracommunautaire", "ex. FR12345678901 (facultatif)"],
];
const ADMIN: [Champ, string, string?][] = [
  ["adminPrenom", "Prénom"],
  ["adminNom", "Nom"],
  ["adminMotDePasse", "Mot de passe", "12 caractères minimum"],
];

/** « Créer mon garage » (lien d'inscription) : le garage et son administrateur, puis connexion directe (accès immédiat). */
export function InscriptionForm({ jeton, email, nomGarage }: { jeton: string; email: string; nomGarage: string }) {
  const router = useRouter();
  const [erreur, setErreur] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(inscriptionInvitationSchema), defaultValues: { jeton, nomGarage } });

  async function onSubmit(values: InscriptionInvitationInput) {
    setErreur(null);
    const res = await fetch("/api/public/inscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    if (!res.ok) {
      setErreur((await res.json().catch(() => null))?.error?.message ?? "L'inscription n'a pas abouti. Réessayez.");
      return;
    }
    const connexion = await signIn("credentials", { email, password: values.adminMotDePasse, redirect: false });
    if (connexion?.ok && !connexion.error) {
      router.replace("/dashboard");
      router.refresh();
    } else {
      router.replace("/login");
    }
  }

  const champ = ([nom, label, aide]: [Champ, string, string?]) => (
    <Field key={nom} label={label} htmlFor={nom} error={errors[nom]?.message} hint={aide}>
      {nom === "adresse" ? (
        <Controller control={control} name="adresse" render={({ field }) => <AdresseInput id="adresse" value={field.value ?? ""} onChange={field.onChange} jeton={jeton} invalide={!!errors.adresse} />} />
      ) : (
      <Input
        id={nom}
        type={nom === "adminMotDePasse" ? "password" : nom === "email" ? "email" : "text"}
        autoComplete={nom === "adminMotDePasse" ? "new-password" : "off"}
        aria-invalid={!!errors[nom]}
        {...register(nom)}
      />
      )}
    </Field>
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-semibold">Votre garage</legend>
        {GARAGE.map(champ)}
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-semibold">Votre compte administrateur</legend>
        <div className="grid gap-3 sm:grid-cols-2">{ADMIN.slice(0, 2).map(champ)}</div>
        <Field label="E-mail de connexion" htmlFor="adminEmail" hint="Celui auquel votre lien d'inscription a été envoyé.">
          <Input id="adminEmail" type="email" value={email} readOnly autoComplete="username" className="bg-muted" />
        </Field>
        {ADMIN.slice(2).map(champ)}
      </fieldset>
      {erreur && (
        <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
          {erreur}
        </p>
      )}
      <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
        Créer mon garage
      </Button>
    </form>
  );
}
