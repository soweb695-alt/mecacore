import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/app";
import { InscriptionForm } from "./inscription-form";

export const metadata: Metadata = { title: "Créer mon garage" };

export default function InscriptionPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG statique */}
        <img src="/logo.svg" alt={APP_NAME} className="mb-8 h-12 w-auto" />
        <h1 className="text-xl font-semibold">Créer mon garage</h1>
        <p className="mb-6 mt-1 text-sm text-muted-foreground">
          Votre espace {APP_NAME} est prêt en une minute. Vos données sont séparées de celles des autres garages.
        </p>
        <InscriptionForm />
        <p className="mt-6 text-sm text-muted-foreground">
          Déjà inscrit ?{" "}
          <Link href="/login" className="text-link hover:underline">
            Se connecter
          </Link>
        </p>
      </div>
    </div>
  );
}
