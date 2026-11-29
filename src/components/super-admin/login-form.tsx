"use client";

import { Loader2 } from "lucide-react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SuperAdminLoginForm() {
  const router = useRouter();
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErreur(null);
        setPending(true);
        const res = await signIn("super-admin", { email: String(f.get("email") ?? ""), password: String(f.get("password") ?? ""), redirect: false });
        setPending(false);
        if (res?.ok && !res.error) {
          router.replace("/super-admin");
          router.refresh();
        } else setErreur(res?.error === "TROP_DE_TENTATIVES" ? "Trop de tentatives. Réessayez dans 15 minutes." : "Identifiants incorrects.");
      }}
    >
      <Field label="Adresse e-mail" htmlFor="sa-email">
        <Input id="sa-email" name="email" type="email" autoComplete="username" />
      </Field>
      <Field label="Mot de passe" htmlFor="sa-password">
        <Input id="sa-password" name="password" type="password" autoComplete="current-password" />
      </Field>
      {erreur && (
        <p role="alert" className="text-sm text-destructive">
          {erreur}
        </p>
      )}
      <Button type="submit" className="w-full" size="lg" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        Se connecter
      </Button>
    </form>
  );
}
