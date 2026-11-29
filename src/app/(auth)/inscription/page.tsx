import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/app";
import { lireInvitation, messageLien } from "@/lib/services/invitations";
import { InscriptionForm } from "./inscription-form";

export const metadata: Metadata = { title: "Créer mon garage" };

/** Inscription uniquement avec un lien personnel envoyé par le Super Admin (valable 7 jours, une seule fois). */
export default async function InscriptionPage({ searchParams }: { searchParams: Promise<{ jeton?: string | string[] }> }) {
  const brut = (await searchParams).jeton;
  const jeton = typeof brut === "string" ? brut : "";
  const lien = jeton ? await lireInvitation(jeton) : null;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG statique */}
        <img src="/logo.svg" alt={APP_NAME} className="mb-8 h-12 w-auto" />
        <h1 className="text-xl font-semibold">Créer mon garage</h1>
        {lien?.ok ? (
          <>
            <p className="mb-6 mt-1 text-sm text-muted-foreground">
              Votre espace {APP_NAME} est prêt en une minute. Vos données sont séparées de celles des autres garages.
            </p>
            <InscriptionForm jeton={jeton} email={lien.email} nomGarage={lien.nomGarage} />
          </>
        ) : (
          <p role="alert" className="mt-4 rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
            {lien ? messageLien(lien.raison) : `L'inscription à ${APP_NAME} se fait avec le lien personnel que nous vous avons envoyé.`}
          </p>
        )}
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
