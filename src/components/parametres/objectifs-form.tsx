"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/forms/form-dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { prixHTDepuisTTC, prixTTCDepuisHT } from "@/lib/money";
import { objectifsSchema } from "@/lib/validators/parametres";

const lire = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "").replace(",", ".")));
const texte = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

/** Objectifs de chiffre d'affaires : on saisit le HT ou le TTC (TVA 20 %), l'autre se calcule. Vide = pas d'objectif. */
export function ObjectifsForm({ semaineHT, moisHT }: { semaineHT: number | null; moisHT: number | null }) {
  const router = useRouter();
  const [v, setV] = useState({
    semaineHT: texte(semaineHT),
    semaineTTC: texte(semaineHT === null ? null : prixTTCDepuisHT(semaineHT, 20)),
    moisHT: texte(moisHT),
    moisTTC: texte(moisHT === null ? null : prixTTCDepuisHT(moisHT, 20)),
  });
  const [erreur, setErreur] = useState<string>();
  const [pending, setPending] = useState(false);

  function saisir(periode: "semaine" | "mois", base: "HT" | "TTC", valeur: string) {
    const n = lire(valeur);
    const autre = n === null || !Number.isFinite(n) ? "" : texte(base === "HT" ? prixTTCDepuisHT(n, 20) : prixHTDepuisTTC(n, 20));
    setV((x) => ({ ...x, [`${periode}${base}`]: valeur, [`${periode}${base === "HT" ? "TTC" : "HT"}`]: autre }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = objectifsSchema.safeParse({ objectifSemaineHT: lire(v.semaineHT), objectifMoisHT: lire(v.moisHT) });
    if (!parsed.success || [parsed.data?.objectifSemaineHT, parsed.data?.objectifMoisHT].some((n) => n !== null && n !== undefined && !Number.isFinite(n))) return setErreur("Montant invalide");
    setErreur(undefined);
    setPending(true);
    try {
      await api("/api/parametres/objectifs", "PUT", parsed.data);
      toast.success("Objectifs enregistrés");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setPending(false);
    }
  }

  const ligne = (periode: "semaine" | "mois", titre: string) => (
    <tr>
      <th scope="row" className="py-2 pr-4 text-left font-medium">
        {titre}
      </th>
      <td className="py-2 pr-3">
        <Input aria-label={`Objectif ${titre.toLowerCase()} HT`} inputMode="decimal" placeholder="Pas d'objectif" className="w-44" value={v[`${periode}HT`]} onChange={(e) => saisir(periode, "HT", e.target.value)} />
      </td>
      <td className="py-2">
        <Input aria-label={`Objectif ${titre.toLowerCase()} TTC`} inputMode="decimal" placeholder="Pas d'objectif" className="w-44" value={v[`${periode}TTC`]} onChange={(e) => saisir(periode, "TTC", e.target.value)} />
      </td>
    </tr>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <table className="text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th />
            <th className="pb-1 font-medium">Objectif HT (€)</th>
            <th className="pb-1 font-medium">Objectif TTC (€)</th>
          </tr>
        </thead>
        <tbody>
          {ligne("semaine", "Par semaine")}
          {ligne("mois", "Par mois")}
        </tbody>
      </table>
      {erreur && <p className="text-sm text-destructive">{erreur}</p>}
      <SubmitButton pending={pending}>Enregistrer</SubmitButton>
    </form>
  );
}
