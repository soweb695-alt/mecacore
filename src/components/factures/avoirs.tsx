"use client";

import { ReceiptText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { calculerTotaux, formatEUR } from "@/lib/money";

export interface LigneAvoirable {
  id: string;
  designation: string;
  type: string;
  pieceId: string | null;
  quantite: number;
  restante: number;
  prixUnitaireHT: number;
  prixUnitaireTTC: number | null;
  tvaRate: number;
}

interface Choix {
  coche: boolean;
  quantite: string;
  stock: boolean;
}

const lire = (v: string) => Number(v.replace(",", "."));

/**
 * « Créer un avoir » : lignes cochées et quantités reprises, remise en stock des pièces (confirmée avant l'émission),
 * remboursement du client ou déduction d'une prochaine facture. Numérotation à part (AV-…).
 */
export function CreerAvoirButton({ factureId, numero, lignes, ratioRemise }: { factureId: string; numero: string; lignes: LigneAvoirable[]; /** Remise globale de la facture (total HT ÷ total HT avant remise). */ ratioRemise: number }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [choix, setChoix] = useState<Record<string, Choix>>({});
  const [remboursement, setRemboursement] = useState<"REMBOURSE" | "A_DEDUIRE">("REMBOURSE");
  const [confirmation, setConfirmation] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const c = (id: string): Choix => choix[id] ?? { coche: false, quantite: "1", stock: true };
  const maj = (id: string, v: Partial<Choix>) => setChoix((x) => ({ ...x, [id]: { ...c(id), ...v } }));
  const retenues = lignes.filter((l) => c(l.id).coche);
  const total = useMemo(
    () => calculerTotaux(retenues.map((l) => ({ quantite: lire(c(l.id).quantite) || 0, prixUnitaireHT: l.prixUnitaireHT, prixUnitaireTTC: l.prixUnitaireTTC, tvaRate: l.tvaRate }))).totalTTC * ratioRemise,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [choix, ratioRemise],
  );
  const enStock = retenues.filter((l) => l.type === "PIECE" && l.pieceId && c(l.id).stock);

  function verifier(): string | null {
    if (retenues.length === 0) return "Cochez au moins une ligne.";
    for (const l of retenues) {
      const q = lire(c(l.id).quantite);
      if (!(q > 0) || q > l.restante) return `« ${l.designation} » : quantité entre 1 et ${l.restante}.`;
      if (l.pieceId && !Number.isInteger(q)) return `« ${l.designation} » : quantité entière.`;
    }
    return null;
  }

  async function emettre() {
    setPending(true);
    setErreur(null);
    try {
      const r = await api<{ numero: string }>(`/api/factures/${factureId}/avoirs`, "POST", {
        remboursement,
        lignes: retenues.map((l) => ({ ligneFactureId: l.id, quantite: lire(c(l.id).quantite), remiseEnStock: l.type === "PIECE" && !!l.pieceId && c(l.id).stock })),
      });
      toast.success(`Avoir ${r.numero} émis`);
      setOuvert(false);
      setConfirmation(false);
      setChoix({});
      router.refresh();
    } catch (e) {
      setConfirmation(false);
      setErreur(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOuvert(true)}>
        <ReceiptText aria-hidden />
        Créer un avoir
      </Button>
      <Dialog
        open={ouvert}
        onOpenChange={(o) => {
          setOuvert(o);
          if (!o) setConfirmation(false);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Créer un avoir — facture {numero}</DialogTitle>
            <DialogDescription>Cochez les lignes et indiquez la quantité à reprendre.</DialogDescription>
          </DialogHeader>
          {confirmation ? (
            <div className="space-y-4 text-sm">
              <p className="font-medium">Remettre ces pièces en stock ?</p>
              <ul className="list-inside list-disc">
                {enStock.map((l) => (
                  <li key={l.id}>
                    {l.designation} × {c(l.id).quantite}
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground">Le stock augmente dès l&apos;émission de l&apos;avoir.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirmation(false)} disabled={pending}>
                  Retour
                </Button>
                <Button onClick={emettre} disabled={pending}>
                  Oui, remettre en stock et émettre l&apos;avoir
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="py-1.5 pr-2" />
                      <th className="py-1.5 pr-2 font-medium">Ligne</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Facturé</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Qté avoir</th>
                      <th className="py-1.5 font-medium">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {lignes.map((l) => {
                      const x = c(l.id);
                      return (
                        <tr key={l.id}>
                          <td className="py-2 pr-2">
                            <input type="checkbox" className="size-4 accent-primary" aria-label={`Reprendre ${l.designation}`} checked={x.coche} onChange={(e) => maj(l.id, { coche: e.target.checked })} />
                          </td>
                          <td className="py-2 pr-2">
                            {l.designation}
                            {l.restante < l.quantite && <span className="block text-xs text-muted-foreground">déjà repris : {l.quantite - l.restante}</span>}
                          </td>
                          <td className="py-2 pr-2 text-right tabular-nums">{l.quantite}</td>
                          <td className="py-2 pr-2 text-right">
                            <Input aria-label={`Quantité avoir ${l.designation}`} inputMode="decimal" className="ml-auto h-8 w-20 text-right" disabled={!x.coche} value={x.quantite} onChange={(e) => maj(l.id, { quantite: e.target.value })} />
                          </td>
                          <td className="py-2">
                            {l.type === "PIECE" && l.pieceId ? (
                              <label className="flex items-center gap-1.5 text-xs">
                                <input type="checkbox" className="size-4 accent-primary" disabled={!x.coche} checked={x.stock} onChange={(e) => maj(l.id, { stock: e.target.checked })} />
                                Remettre en stock
                              </label>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-right font-semibold">Total avoir : {formatEUR(total)} TTC</p>
              <fieldset className="space-y-1.5">
                <legend className="mb-1 font-medium">Remboursement</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="remboursement" className="accent-primary" checked={remboursement === "REMBOURSE"} onChange={() => setRemboursement("REMBOURSE")} />
                  Rembourser le client
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="remboursement" className="accent-primary" checked={remboursement === "A_DEDUIRE"} onChange={() => setRemboursement("A_DEDUIRE")} />
                  À déduire d&apos;une prochaine facture (proposé au paiement)
                </label>
              </fieldset>
              {erreur && (
                <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-destructive">
                  {erreur}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setOuvert(false)}>
                  Annuler
                </Button>
                <Button
                  disabled={pending}
                  onClick={() => {
                    const e = verifier();
                    if (e) return setErreur(e);
                    setErreur(null);
                    if (enStock.length) setConfirmation(true);
                    else void emettre();
                  }}
                >
                  Émettre l&apos;avoir
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Avoirs « à déduire » du client, proposés au paiement de la facture. */
export function UtiliserAvoir({ factureId, avoirs }: { factureId: string; avoirs: { id: string; numero: string; disponible: number }[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  async function utiliser(avoirId: string) {
    setPending(avoirId);
    try {
      const r = await api<{ montant: number }>(`/api/factures/${factureId}/utiliser-avoir`, "POST", { avoirId });
      toast.success(`Avoir utilisé : ${formatEUR(r.montant)} déduits`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Une erreur est survenue.");
    } finally {
      setPending(null);
    }
  }
  return (
    <div className="space-y-2">
      {avoirs.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/30 bg-success-bg px-3 py-2">
          <span>
            Avoir disponible : <b>{a.numero}</b> · <b className="tabular-nums">{formatEUR(a.disponible)}</b>
          </span>
          <Button size="sm" onClick={() => utiliser(a.id)} disabled={pending !== null}>
            Utiliser l&apos;avoir
          </Button>
        </div>
      ))}
    </div>
  );
}
