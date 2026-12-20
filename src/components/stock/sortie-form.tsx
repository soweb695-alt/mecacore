"use client";

import { Loader2, PackageMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { SearchPicker } from "@/components/devis/search-picker";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/client-api";
import { sortieSchema } from "@/lib/validators/sortie";

export interface PieceSortie {
  id: string;
  reference: string;
  nom: string;
  stock: number;
}

interface OrdreSortie {
  id: string;
  numero: string;
  devis: { vehicule: { marque: string; modele: string; immatriculation: string } | null };
}

interface Resultat {
  reference: string;
  stock: number;
  negatif: boolean;
  sousSeuil: boolean;
  commandes: string[];
}

/**
 * Sortie de pièces pour le garage (consommables) : pièce, quantité, motif et ordre de réparation facultatifs.
 * Non facturée. Stock insuffisant : la sortie est enregistrée quand même, avec une alerte.
 */
export function SortieForm({ piece: pieceFixe, onDone }: { piece?: PieceSortie; onDone?: () => void }) {
  const router = useRouter();
  const [piece, setPiece] = useState<PieceSortie | null>(pieceFixe ?? null);
  const [quantite, setQuantite] = useState("1");
  const [motif, setMotif] = useState("");
  const [ordreId, setOrdreId] = useState("");
  const [ordres, setOrdres] = useState<OrdreSortie[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let annule = false;
    api<OrdreSortie[]>("/api/sorties/ordres", "GET")
      .then((o) => !annule && setOrdres(o))
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, []);
  const fetchPieces = useCallback(async (q: string) => api<PieceSortie[]>(`/api/sorties/pieces?q=${encodeURIComponent(q)}`, "GET"), []);

  const qte = Number(quantite.replace(",", "."));
  const manque = piece && Number.isInteger(qte) && qte > piece.stock;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    const parsed = sortieSchema.safeParse({ pieceId: piece?.id ?? "", quantite: qte, motif, ordreId: ordreId || null });
    if (!piece) return setErreur("Choisissez la pièce.");
    if (!parsed.success) return setErreur(parsed.error.issues[0]?.message ?? "Sortie invalide");
    setPending(true);
    try {
      const r = await api<Resultat>("/api/sorties", "POST", parsed.data);
      toast.success(`Sortie enregistrée : ${qte} × ${r.reference} (stock : ${r.stock})`);
      if (r.negatif) toast.warning(`Stock de ${r.reference} négatif (${r.stock}) : la pièce est à commander.`);
      if (r.commandes.length) toast.info(`${r.reference} ajoutée aux Pièces à commander (${r.commandes.join(", ")}).`);
      else if (r.sousSeuil && !r.negatif) toast.warning(`${r.reference} est sous le seuil d'alerte (stock : ${r.stock}).`);
      setPiece(pieceFixe ? { ...pieceFixe, stock: r.stock } : null);
      setQuantite("1");
      setMotif("");
      setOrdreId("");
      router.refresh();
      onDone?.();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Pièce</span>
        {piece && (
          <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
            <span>
              <b className="font-mono">{piece.reference}</b> · {piece.nom}
            </span>
            <span className="flex items-center gap-3 text-muted-foreground">
              Stock : {piece.stock}
              {!pieceFixe && (
                <button type="button" className="text-xs text-link hover:underline" onClick={() => setPiece(null)}>
                  Changer
                </button>
              )}
            </span>
          </div>
        )}
        {!piece && (
          <SearchPicker<PieceSortie>
            label="Rechercher la pièce"
            placeholder="Référence ou nom (ex. nettoyant freins)…"
            fetcher={fetchPieces}
            getKey={(p) => p.id}
            renderItem={(p) => (
              <span className="flex justify-between gap-3">
                <span>
                  <b>{p.reference}</b> · {p.nom}
                </span>
                <span className={p.stock <= 0 ? "text-destructive" : "text-muted-foreground"}>stock {p.stock}</span>
              </span>
            )}
            onPick={setPiece}
          />
        )}
      </div>
      <div className="grid grid-cols-[8rem_1fr] gap-3">
        <Field label="Quantité" htmlFor="sortie-qte">
          <Input id="sortie-qte" inputMode="numeric" value={quantite} onChange={(e) => setQuantite(e.target.value)} />
        </Field>
        <Field label="Motif (facultatif)" htmlFor="sortie-motif">
          <Input id="sortie-motif" maxLength={200} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Nettoyage freins, atelier…" />
        </Field>
      </div>
      <Field label="Ordre de réparation (facultatif)" htmlFor="sortie-or" hint="Pour mémoire : la pièce n'est pas facturée au client.">
        <NativeSelect id="sortie-or" value={ordreId} onChange={(e) => setOrdreId(e.target.value)}>
          <option value="">Pour le garage (aucun OR)</option>
          {ordres.map((o) => (
            <option key={o.id} value={o.id}>
              {o.numero}
              {o.devis.vehicule ? ` · ${o.devis.vehicule.marque} ${o.devis.vehicule.modele} · ${o.devis.vehicule.immatriculation}` : ""}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {manque && (
        <p role="status" className="rounded-lg bg-warning-bg px-3 py-2 text-sm text-warning">
          Stock insuffisant ({piece.stock} disponible) : la sortie sera enregistrée et le stock deviendra négatif. La pièce partira dans les Pièces à commander.
        </p>
      )}
      {erreur && (
        <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-destructive">
          {erreur}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onDone && (
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            Annuler
          </Button>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <PackageMinus aria-hidden />}
          Enregistrer la sortie
        </Button>
      </div>
    </form>
  );
}

/** Bouton « Sortie pour le garage » et sa fenêtre (page Stocks, fiche d'une pièce). */
export function SortieButton({ piece, variant = "outline" }: { piece?: PieceSortie; variant?: "outline" | "default" }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOuvert(true)}>
        <PackageMinus aria-hidden />
        Sortie pour le garage
      </Button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Sortie pour le garage</DialogTitle>
            <DialogDescription>Pièce prise pour l&apos;atelier (consommable) : le stock baisse, rien n&apos;est facturé. La sortie est notée dans l&apos;historique.</DialogDescription>
          </DialogHeader>
          {ouvert && <SortieForm piece={piece} onDone={() => setOuvert(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
