"use client";

import { Ban, Copy, Download, LogOut, Mail, Plus, RotateCcw, Send, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/status-badge";
import { AdresseInput } from "@/components/forms/adresse-input";
import { Field } from "@/components/forms/field";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/client-api";
import type { GarageListe } from "@/lib/services/garages";
import type { InvitationEnvoyee, InvitationListe } from "@/lib/services/invitations";
import { cn } from "@/lib/utils";

const ABONNEMENTS = { ESSAI: "Essai", ACTIF: "Actif", SUSPENDU: "Suspendu" } as const;
const dateFR = (iso: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Europe/Paris" }).format(new Date(iso));

const ETATS_LIEN = { EN_ATTENTE: ["En attente", "info"], UTILISE: ["Utilisé", "ok"], EXPIRE: ["Expiré", "warn"], ANNULE: ["Annulé", "neutral"] } as const;

/** Page Super Admin : liens d'inscription, liste des garages, création, accès, abonnement, export et suppression. */
export function GaragesSuperAdmin({ email, garages, invitations, protectionBase, stripeManquant }: { email: string; garages: GarageListe[]; invitations: InvitationListe[]; protectionBase: boolean; stripeManquant: string[] }) {
  const router = useRouter();
  const [creation, setCreation] = useState(false);
  const [invitation, setInvitation] = useState(false);
  const [lienEnvoye, setLienEnvoye] = useState<(InvitationEnvoyee & { destinataire: string }) | null>(null);
  const [abonnement, setAbonnement] = useState<GarageListe | null>(null);
  const [suppression, setSuppression] = useState<GarageListe | null>(null);
  const [pending, setPending] = useState(false);

  async function action(fn: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await fn();
      toast.success(ok);
      router.refresh();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Super Admin · Garages</h1>
          <p className="text-sm text-muted-foreground">Connecté : {email}. Vous voyez les garages inscrits, jamais leurs clients, devis ou factures.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setInvitation(true)}>
            <Send aria-hidden />
            Envoyer un lien d&apos;inscription
          </Button>
          <Button variant="outline" onClick={() => setCreation(true)}>
            <Plus aria-hidden />
            Nouveau garage
          </Button>
          <Button variant="outline" onClick={() => signOut({ callbackUrl: "/super-admin/login" })}>
            <LogOut aria-hidden />
            Déconnexion
          </Button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className={cn("flex items-start gap-2 rounded-lg border p-3 text-sm", protectionBase ? "border-success/30 bg-success/5" : "border-destructive/40 bg-danger-bg")}>
          {protectionBase ? <ShieldCheck className="mt-0.5 size-4 text-success" aria-hidden /> : <ShieldAlert className="mt-0.5 size-4 text-destructive" aria-hidden />}
          <span>
            <b>Cloisonnement PostgreSQL (RLS)</b> : {protectionBase ? "actif." : "CONTOURNÉ par le rôle de connexion à la base. Le filtre de l'application reste actif ; voir la documentation de déploiement."}
          </span>
        </div>
        <div className="rounded-lg border p-3 text-sm">
          <b>Abonnements (Stripe)</b> : {stripeManquant.length === 0 ? "variables configurées (paiement non activé)." : `préparés, non configurés (${stripeManquant.length} variable${stripeManquant.length > 1 ? "s" : ""} vide${stripeManquant.length > 1 ? "s" : ""}).`}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Garages <span className="text-sm font-normal text-muted-foreground">({garages.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table aria-label="Garages">
            <TableHeader>
              <TableRow>
                <TableHead>Garage</TableHead>
                <TableHead>Inscription</TableHead>
                <TableHead className="text-right">Utilisateurs</TableHead>
                <TableHead className="text-right">Factures</TableHead>
                <TableHead>Accès</TableHead>
                <TableHead>Abonnement</TableHead>
                <TableHead className="sr-only">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {garages.map((g) => (
                <TableRow key={g.id}>
                  <TableCell>
                    <div className="font-medium">{g.nom}</div>
                    <div className="text-xs text-muted-foreground">{g.administrateur ?? "aucun administrateur"}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {dateFR(g.createdAt)}
                    <div className="text-xs text-muted-foreground">{g.inscriptionPublique ? "lien d'inscription" : "Super Admin / historique"}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.utilisateurs}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.factures}</TableCell>
                  <TableCell>
                    <StatusBadge tone={g.statut === "ACTIF" ? "ok" : "danger"}>{g.statut === "ACTIF" ? "Actif" : "Suspendu"}</StatusBadge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <StatusBadge tone={g.abonnement === "ACTIF" ? "ok" : g.abonnement === "ESSAI" ? "info" : "warn"}>{ABONNEMENTS[g.abonnement]}</StatusBadge>
                    {g.finEssai && <div className="text-xs text-muted-foreground">fin d&apos;essai {dateFR(g.finEssai)}</div>}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => {
                          const suspendre = g.statut === "ACTIF";
                          if (suspendre && !window.confirm(`Suspendre « ${g.nom} » ? Plus aucun de ses utilisateurs ne pourra se connecter.`)) return;
                          action(() => api(`/api/super-admin/garages/${g.id}`, "PATCH", { statut: suspendre ? "SUSPENDU" : "ACTIF" }), suspendre ? "Garage suspendu" : "Garage réactivé");
                        }}
                      >
                        {g.statut === "ACTIF" ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
                        {g.statut === "ACTIF" ? "Suspendre" : "Réactiver"}
                      </Button>
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => setAbonnement(g)}>
                        Abonnement
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`Supprimer ${g.nom}`} title="Supprimer" disabled={pending} onClick={() => setSuppression(g)}>
                        <Trash2 className="text-destructive" aria-hidden />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            Liens d&apos;inscription <span className="text-sm font-normal text-muted-foreground">(valables 7 jours, une seule fois)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {invitations.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun lien envoyé.</p>
          ) : (
            <Table aria-label="Liens d'inscription">
              <TableHeader>
                <TableRow>
                  <TableHead>Garage</TableHead>
                  <TableHead>Envoyé le</TableHead>
                  <TableHead>Expire le</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead className="sr-only">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>
                      <div className="font-medium">{i.nomGarage}</div>
                      <div className="text-xs text-muted-foreground">{i.email}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{dateFR(i.envoyeLe)}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{i.etat === "UTILISE" ? "—" : dateFR(i.expireLe)}</TableCell>
                    <TableCell>
                      <StatusBadge tone={ETATS_LIEN[i.etat][1]}>{ETATS_LIEN[i.etat][0]}</StatusBadge>
                    </TableCell>
                    <TableCell>
                      {i.etat !== "UTILISE" && (
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pending}
                            onClick={async () => {
                              setPending(true);
                              try {
                                const r = await api<InvitationEnvoyee>(`/api/super-admin/invitations/${i.id}`, "POST");
                                setLienEnvoye({ ...r, destinataire: i.email });
                                router.refresh();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
                              } finally {
                                setPending(false);
                              }
                            }}
                          >
                            <Mail aria-hidden />
                            Renvoyer
                          </Button>
                          {i.etat === "EN_ATTENTE" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={pending}
                              onClick={() => window.confirm(`Annuler le lien envoyé à ${i.email} ? Il ne fonctionnera plus.`) && action(() => api(`/api/super-admin/invitations/${i.id}`, "DELETE"), "Lien annulé")}
                            >
                              <X aria-hidden />
                              Annuler
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <NouvelleInvitation
        ouvert={invitation}
        onClose={() => setInvitation(false)}
        onEnvoye={(r) => {
          setInvitation(false);
          setLienEnvoye(r);
          router.refresh();
        }}
      />
      {lienEnvoye && <LienEnvoye r={lienEnvoye} onClose={() => setLienEnvoye(null)} />}
      <NouveauGarage ouvert={creation} onClose={() => setCreation(false)} onCree={() => router.refresh()} />
      {abonnement && <Abonnement g={abonnement} onClose={() => setAbonnement(null)} enregistrer={(v) => action(() => api(`/api/super-admin/garages/${abonnement.id}`, "PATCH", v), "Abonnement enregistré")} />}
      {suppression && (
        <Suppression
          g={suppression}
          onClose={() => setSuppression(null)}
          supprimer={(confirmationNom) => action(() => api(`/api/super-admin/garages/${suppression.id}`, "DELETE", { confirmationNom }), `« ${suppression.nom} » supprimé`)}
        />
      )}
    </div>
  );
}

function NouvelleInvitation({ ouvert, onClose, onEnvoye }: { ouvert: boolean; onClose: () => void; onEnvoye: (r: InvitationEnvoyee & { destinataire: string }) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Envoyer un lien d&apos;inscription</DialogTitle>
          <DialogDescription>
            Le garagiste reçoit un lien personnel, valable 7 jours et utilisable une seule fois. Il y saisit les informations de son garage et choisit son mot de passe ; son e-mail de connexion sera celui-ci.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setErreur(null);
            setPending(true);
            const valeurs = Object.fromEntries(new FormData(e.currentTarget)) as { email: string; nomGarage: string };
            try {
              const r = await api<InvitationEnvoyee>("/api/super-admin/invitations", "POST", valeurs);
              onEnvoye({ ...r, destinataire: valeurs.email.trim().toLowerCase() });
            } catch (err) {
              setErreur(err instanceof Error ? err.message : "Une erreur est survenue.");
            } finally {
              setPending(false);
            }
          }}
        >
          <Field label="E-mail du garagiste" htmlFor="inv-email">
            <Input id="inv-email" name="email" type="email" autoComplete="off" />
          </Field>
          <Field label="Nom du garage (il pourra le corriger)" htmlFor="inv-nom">
            <Input id="inv-nom" name="nomGarage" autoComplete="off" />
          </Field>
          {erreur && (
            <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
              {erreur}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              <Send aria-hidden />
              Créer et envoyer le lien
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Lien créé : état de l'e-mail et lien à copier (SMS, WhatsApp…). Il n'est affiché qu'une fois. */
function LienEnvoye({ r, onClose }: { r: InvitationEnvoyee & { destinataire: string }; onClose: () => void }) {
  const message = {
    envoye: { texte: `E-mail envoyé à ${r.destinataire}.`, classe: "border-success/30 bg-success/5" },
    non_configure: { texte: "L'envoi d'e-mails n'est pas configuré (Brevo) : aucun e-mail n'est parti. Copiez le lien ci-dessous pour l'envoyer vous-même.", classe: "border-warning/30 bg-warning-bg" },
    echec: { texte: "L'e-mail n'a pas pu partir. Copiez le lien ci-dessous pour l'envoyer vous-même, ou utilisez « Renvoyer » plus tard.", classe: "border-destructive/40 bg-danger-bg" },
  }[r.email];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Lien d&apos;inscription créé</DialogTitle>
          <DialogDescription>Valable 7 jours, une seule fois. Ce lien n&apos;est affiché qu&apos;ici : pour le revoir, utilisez « Renvoyer » (un nouveau lien remplace alors l&apos;ancien).</DialogDescription>
        </DialogHeader>
        <p role="status" className={cn("rounded-lg border p-3 text-sm", message.classe)}>
          {message.texte}
        </p>
        <Field label="Lien à copier" htmlFor="inv-lien">
          <Input id="inv-lien" value={r.lien} readOnly onFocus={(e) => e.currentTarget.select()} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(r.lien);
                toast.success("Lien copié");
              } catch {
                toast.error("Copie impossible : sélectionnez le lien et copiez-le.");
              }
            }}
          >
            <Copy aria-hidden />
            Copier le lien
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NouveauGarage({ ouvert, onClose, onCree }: { ouvert: boolean; onClose: () => void; onCree: () => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [adresse, setAdresse] = useState("");
  const [pending, setPending] = useState(false);
  const champs: [string, string, string?][] = [
    ["nomGarage", "Nom du garage"],
    ["adresse", "Adresse"],
    ["telephone", "Téléphone"],
    ["email", "E-mail du garage"],
    ["siret", "SIRET (14 chiffres)"],
    ["tvaNumber", "N° de TVA (facultatif)"],
    ["adminPrenom", "Prénom de l'administrateur"],
    ["adminNom", "Nom de l'administrateur"],
    ["adminEmail", "E-mail de connexion de l'administrateur"],
    ["adminMotDePasse", "Mot de passe provisoire (12 caractères minimum)", "password"],
  ];
  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nouveau garage</DialogTitle>
          <DialogDescription>Le garage démarre avec les réglages par défaut (catégories, fiche de contrôle), sans tarifs, clients ni stock. Communiquez le mot de passe provisoire à l&apos;administrateur.</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setErreur(null);
            setPending(true);
            try {
              await api("/api/super-admin/garages", "POST", Object.fromEntries(new FormData(e.currentTarget)));
              toast.success("Garage créé");
              onCree();
              onClose();
            } catch (err) {
              setErreur(err instanceof Error ? err.message : "Une erreur est survenue.");
            } finally {
              setPending(false);
            }
          }}
        >
          {champs.map(([nom, label, type]) => (
            <Field key={nom} label={label} htmlFor={`sa-${nom}`}>
              {nom === "adresse" ? <AdresseInput id="sa-adresse" nom="adresse" value={adresse} onChange={setAdresse} superAdmin /> : <Input id={`sa-${nom}`} name={nom} type={type ?? "text"} autoComplete="off" />}
            </Field>
          ))}
          {erreur && (
            <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
              {erreur}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              Créer le garage
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Abonnement({ g, onClose, enregistrer }: { g: GarageListe; onClose: () => void; enregistrer: (v: { abonnement: string; finEssai: string }) => Promise<boolean> }) {
  const [abo, setAbo] = useState<string>(g.abonnement);
  const [fin, setFin] = useState(g.finEssai ?? "");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Abonnement · {g.nom}</DialogTitle>
          <DialogDescription>Préparation : le statut est enregistré et affiché, aucun paiement n&apos;est encore demandé (Stripe à brancher).</DialogDescription>
        </DialogHeader>
        <Field label="Statut de l'abonnement" htmlFor="sa-abo">
          <NativeSelect id="sa-abo" value={abo} onChange={(e) => setAbo(e.target.value)}>
            {Object.entries(ABONNEMENTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Fin de la période d'essai (facultatif)" htmlFor="sa-fin">
          <Input id="sa-fin" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={async () => (await enregistrer({ abonnement: abo, finEssai: fin })) && onClose()}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Suppression({ g, onClose, supprimer }: { g: GarageListe; onClose: () => void; supprimer: (nom: string) => Promise<boolean> }) {
  const [nom, setNom] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Supprimer « {g.nom} » ?</DialogTitle>
          <DialogDescription>
            Toutes les données du garage (clients, véhicules, devis, factures, stock, comptes…) seront effacées définitivement. Les factures doivent être conservées 10 ans : téléchargez-les d&apos;abord pour les remettre au garage.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm font-medium">1. Télécharger les factures émises ({g.factures})</p>
          {g.factures > 0 ? (
            <div className="flex gap-2">
              <a href={`/api/super-admin/garages/${g.id}/export?format=xlsx`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Download aria-hidden />
                Excel
              </a>
              <a href={`/api/super-admin/garages/${g.id}/export?format=pdf`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Download aria-hidden />
                PDF
              </a>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aucune facture émise.</p>
          )}
          <Field label={`2. Tapez le nom du garage pour confirmer : ${g.nom}`} htmlFor="sa-confirmation">
            <Input id="sa-confirmation" value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="destructive" disabled={nom.trim() !== g.nom.trim()} onClick={async () => (await supprimer(nom)) && onClose()}>
            <Trash2 aria-hidden />
            Supprimer définitivement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
