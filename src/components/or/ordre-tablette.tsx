"use client";

import { Camera, CheckCircle2, Circle, Loader2, Package, PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/forms/field";
import { SignaturePad } from "@/components/or/signature-pad";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

interface Props {
  ordreId: string;
  statut: "EN_ATTENTE_SIGNATURE" | "SIGNE" | "EN_COURS" | "A_TRAITER_MAGASIN" | "FACTURE";
  /** Tâches (prestations du devis) avec les pièces à monter : celles du forfait, puis les lignes « Pièce » placées sous la prestation dans le devis. */
  taches: { id: string; designation: string; dureeHeures: number; terminee: boolean; pieces: PieceATravailler[] }[];
  /** Pièces placées avant toute prestation dans le devis. */
  piecesSeules?: PieceATravailler[];
  photos: { id: string; url: string }[];
  signature: boolean;
  /** Kilométrage connu (devis ou véhicule) : pré-rempli à la fin des travaux. */
  kilometrage: number | null;
  /** La fin de l'OR exige une fiche de contrôle validée (transmise au Magasin). */
  ficheValidee: boolean;
  peutModifier: boolean;
}

export interface PieceATravailler {
  reference: string | null;
  nom: string;
  quantite: number;
}

/** Pièces d'une prestation : référence (bien visible pour le magasin et l'atelier), nom, quantité. */
function ListePieces({ pieces }: { pieces: PieceATravailler[] }) {
  return (
    <ul aria-label="Pièces" className="mt-1 space-y-1">
      {pieces.map((p, i) => (
        <li key={i} className="flex items-center gap-2 text-sm">
          <Package className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {p.reference && <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary">{p.reference}</span>}
          <span className="flex-1">{p.nom}</span>
          <span className="font-medium tabular-nums">× {p.quantite.toLocaleString("fr-FR")}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Réduit la photo sur la tablette avant l'envoi (1600 px maximum, JPEG ~80 %) : quelques centaines de Ko au lieu de
 * plusieurs Mo, et les photos iPhone (HEIC) deviennent du JPEG. Si le navigateur ne sait pas la lire, elle part telle quelle.
 */
async function reduirePhoto(f: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * k);
    canvas.height = Math.round(img.height * k);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.8));
    return blob && blob.size > 0 ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : f;
  } catch {
    return f;
  }
}

export function OrdreTablette({ ordreId, statut, taches, piecesSeules = [], photos, signature, kilometrage, ficheValidee, peutModifier }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [signOuvert, setSignOuvert] = useState(false);
  const [finOuverte, setFinOuverte] = useState(false);
  const [km, setKm] = useState(kilometrage != null ? String(kilometrage) : "");
  const [erreurFin, setErreurFin] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const termine = statut === "A_TRAITER_MAGASIN" || statut === "FACTURE";

  async function terminer() {
    setErreurFin(null);
    const valeur = Number(km.replace(/\s/g, ""));
    if (km.trim() === "" || !Number.isInteger(valeur) || valeur < 0) return setErreurFin("Indiquez le kilométrage relevé au compteur.");
    setPending(true);
    try {
      await api(`/api/ordres-reparation/${ordreId}/terminer`, "POST", { kilometrage: valeur });
      toast.success("Ordre terminé et transmis au Magasin");
      setFinOuverte(false);
      router.refresh();
    } catch (e) {
      setErreurFin(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  async function action<T>(fn: () => Promise<T>, ok?: string) {
    setPending(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  async function envoyerPhoto(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("photo", await reduirePhoto(f));
    await action(async () => {
      const res = await fetch(`/api/ordres-reparation/${ordreId}/photos`, { method: "POST", body: fd, credentials: "same-origin" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "Envoi impossible.");
    }, "Photo ajoutée");
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {peutModifier && (
          <>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Ajouter une photo" onChange={(e) => envoyerPhoto(e.target.files?.[0])} />
            <Button size="lg" variant="outline" className="h-auto min-h-16 text-base" disabled={pending} onClick={() => fileRef.current?.click()}>
              <Camera aria-hidden />
              Ajouter une photo
            </Button>
          </>
        )}
      </div>

      {statut === "EN_ATTENTE_SIGNATURE" && peutModifier && (
        <div className="flex items-center justify-between rounded-xl border border-warning/30 bg-warning-bg p-4 text-warning">
          <span className="text-sm font-medium">En attente de la signature du client avant de démarrer les travaux.</span>
          <Button onClick={() => setSignOuvert(true)}>
            <PenLine aria-hidden />
            Faire signer
          </Button>
        </div>
      )}
      {signature && <p className="text-sm text-success">Ordre signé par le client.</p>}

      <div>
        <h2 className="mb-2 text-sm font-semibold">Travaux et pièces</h2>
        {piecesSeules.length > 0 && (
          <div className="mb-2 rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">Pièces à prévoir</p>
            <ListePieces pieces={piecesSeules} />
          </div>
        )}
        {taches.length === 0 && <p className="text-sm text-muted-foreground">Aucune tâche sur cet ordre.</p>}
        {taches.map((t) => (
          <div key={t.id} className="mb-2 rounded-xl border bg-card">
            <button
              type="button"
              disabled={!peutModifier || pending || termine}
              onClick={() => action(() => api(`/api/ordres-reparation/${ordreId}/taches/${t.id}`, "PATCH", { terminee: !t.terminee }))}
              className="flex w-full items-center gap-3.5 rounded-xl p-4 text-left text-base transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
              aria-pressed={t.terminee}
            >
              {t.terminee ? <CheckCircle2 className="size-6 text-success" aria-hidden /> : <Circle className="size-6 text-muted-foreground" aria-hidden />}
              <span className={t.terminee ? "flex-1 text-muted-foreground line-through" : "flex-1"}>{t.designation}</span>
              {t.dureeHeures > 0 && <span className="text-sm text-muted-foreground">{t.dureeHeures} h</span>}
            </button>
            {t.pieces.length > 0 && (
              <div className="-mt-2 px-4 pb-3 pl-[3.6rem]">
                <ListePieces pieces={t.pieces} />
              </div>
            )}
          </div>
        ))}
      </div>

      {photos.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold">Photos ({photos.length})</h2>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {photos.map((p) => (
              <a key={p.id} href={`/api/fichiers/${p.url}`} target="_blank" rel="noopener">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/fichiers/${p.url}`} alt="Photo de l'ordre de réparation" className="aspect-square w-full rounded-lg border object-cover" loading="lazy" />
              </a>
            ))}
          </div>
        </div>
      )}

      {peutModifier && (statut === "SIGNE" || statut === "EN_COURS") && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={pending || !ficheValidee} onClick={() => setFinOuverte(true)}>
            <CheckCircle2 aria-hidden />
            Terminer l&apos;ordre
          </Button>
          {!ficheValidee && <span className="text-sm text-muted-foreground">Validez d&apos;abord la fiche de contrôle ci-dessous.</span>}
        </div>
      )}

      <Dialog open={finOuverte} onOpenChange={(o) => !pending && setFinOuverte(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Terminer l&apos;ordre de réparation</DialogTitle>
            <DialogDescription>L&apos;ordre passe « À traiter par le Magasin » et la facture est préparée en brouillon.</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              terminer();
            }}
          >
            <Field label="Kilométrage au compteur" htmlFor="or-km" hint="Mention obligatoire sur la facture ; met aussi à jour la fiche du véhicule.">
              <Input id="or-km" inputMode="numeric" autoFocus value={km} onChange={(e) => setKm(e.target.value)} />
            </Field>
            {erreurFin && (
              <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
                {erreurFin}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={pending} onClick={() => setFinOuverte(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                Terminer et transmettre
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={signOuvert} onOpenChange={setSignOuvert}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Signature du client</DialogTitle>
            <DialogDescription>Le client signe pour autoriser les travaux décrits dans le devis.</DialogDescription>
          </DialogHeader>
          <SignaturePad
            pending={pending}
            onSave={(image) =>
              action(async () => {
                await api(`/api/ordres-reparation/${ordreId}/signature`, "POST", { image });
                setSignOuvert(false);
              }, "Signature enregistrée")
            }
          />
          {pending && <Loader2 className="mx-auto animate-spin" aria-hidden />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
