import type { Metadata } from "next";
import { BanqueForm } from "@/components/parametres/banque-form";
import { BrevoConnexion } from "@/components/parametres/brevo-connexion";
import { GmailConnexion } from "@/components/parametres/gmail-connexion";
import { GarageForm } from "@/components/parametres/garage-form";
import { HorairesForm } from "@/components/parametres/horaires-form";
import { LogoUpload } from "@/components/parametres/logo-upload";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { manquesBrevo } from "@/lib/integrations/brevo";
import { requirePage } from "@/lib/session";
import { lireHoraires } from "@/lib/validators/parametres";
import { garageCourant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Mon Garage" };

export default async function MonGaragePage() {
  await requirePage("update", "parametre");
  const g = await db.parametreGarage.findUnique({ where: { tenantId: await garageCourant() } });
  return (
    <>
      <PageHeader title="Mon Garage" description="Coordonnées et mentions légales des PDF, horaires d'ouverture, envoi des e-mails, logo et IBAN. Les modèles d'e-mails sont dans Paramètres › Communication." />
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Coordonnées et mentions légales</CardTitle>
            <CardDescription>Nom, adresse et contacts en en-tête des PDF ; SIRET, TVA, forme juridique, capital et RCS en pied de page.</CardDescription>
          </CardHeader>
          <CardContent>
            <GarageForm
              initial={{ nomGarage: g?.nomGarage ?? "", adresse: g?.adresse ?? "", telephone: g?.telephone ?? "", email: g?.email ?? "", siret: g?.siret ?? "", tvaNumber: g?.tvaNumber ?? "", formeJuridique: g?.formeJuridique ?? "", capitalSocial: g?.capitalSocial ?? "", rcs: g?.rcs ?? "" }}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Horaires d&apos;ouverture</CardTitle>
            <CardDescription>Repris dans les e-mails envoyés aux clients (véhicule prêt, rappel de rendez-vous).</CardDescription>
          </CardHeader>
          <CardContent>
            <HorairesForm initial={lireHoraires(g?.horaires)} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Envoi des e-mails</CardTitle>
            <CardDescription>
              Devis, factures, bons de livraison, véhicule prêt, rappels et campagnes partent du compte Gmail du garage s&apos;il est renseigné ci-dessous, sinon par Brevo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Envoyer avec le compte Gmail du garage (recommandé sans nom de domaine)</h3>
              <GmailConnexion adresse={g?.gmailAdresse ?? null} />
            </section>
            <section className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-semibold">{g?.gmailAdresse ? "Brevo (non utilisé tant que le compte Gmail est renseigné)" : "Brevo"}</h3>
              <p className="text-xs text-muted-foreground">La clé se règle chez l&apos;hébergeur ; l&apos;expéditeur dans Paramètres › Communication. L&apos;e-mail de test passe par le mode d&apos;envoi actif.</p>
              <BrevoConnexion manques={g?.gmailAdresse ? [] : manquesBrevo(g?.expediteurEmail)} expediteur={g?.gmailAdresse ?? (g?.expediteurEmail?.trim() || process.env.BREVO_SENDER_EMAIL?.trim() || null)} emailGarage={g?.email ?? ""} />
            </section>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Logo</CardTitle>
            <CardDescription>Affiché à gauche de l&apos;en-tête des PDF.</CardDescription>
          </CardHeader>
          <CardContent>
            <LogoUpload version={g?.logoMaj?.toISOString() ?? g?.logoUrl ?? null} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Coordonnées bancaires</CardTitle>
            <CardDescription>Imprimées sur les factures réglées par virement.</CardDescription>
          </CardHeader>
          <CardContent>
            <BanqueForm iban={g?.iban ?? ""} bic={g?.bic ?? ""} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
