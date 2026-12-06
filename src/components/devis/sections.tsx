"use client";

import { GripVertical, Trash2 } from "lucide-react";
import { useState, type Dispatch, type DragEvent, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deplacer, estTitreSection, type TitreSection } from "@/lib/sections";

/**
 * Déplacement des lignes et des titres de section d'un écran de saisie : glisser-déposer par la poignée,
 * ou flèches haut / bas du clavier quand la poignée a le focus.
 */
export function useDeplacement<R extends { key: string }>(rangs: R[], setRangs: Dispatch<SetStateAction<R[]>>) {
  const [arme, setArme] = useState<string | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);

  const propsRang = (key: string) => ({
    draggable: arme === key,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
    },
    onDragOver: (e: DragEvent) => {
      if (!arme) return;
      e.preventDefault();
      setSurvol(key);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      const de = e.dataTransfer.getData("text/plain") || arme;
      if (de) setRangs((r) => deplacer(r, de, key));
      setArme(null);
      setSurvol(null);
    },
    onDragEnd: () => {
      setArme(null);
      setSurvol(null);
    },
    "data-survol": survol === key && arme !== key ? true : undefined,
  });

  const poignee = (key: string, libelle: string) => (
    <button
      type="button"
      className="flex h-8 w-6 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:bg-muted active:cursor-grabbing"
      aria-label={`Déplacer ${libelle} (glisser, ou flèches haut et bas)`}
      title="Glisser pour déplacer"
      onPointerDown={() => setArme(key)}
      onPointerUp={() => setArme(null)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        const i = rangs.findIndex((r) => r.key === key);
        const voisin = rangs[e.key === "ArrowUp" ? i - 1 : i + 1];
        if (voisin) setRangs((r) => deplacer(r, key, voisin.key));
      }}
    >
      <GripVertical className="size-4" aria-hidden />
    </button>
  );

  return { propsRang, poignee };
}

/** Totaux par section (clé du titre → montants des lignes jusqu'à la section suivante) et dernière ligne de chaque section. */
export function totauxParSection<L extends { key: string }>(rangs: (L | TitreSection)[], montant: (l: L) => { totalHT: number; totalTTC: number }) {
  const totaux = new Map<string, { titre: string; totalHT: number; totalTTC: number }>();
  /** Clé de la dernière ligne d'une section → clé de son titre. */
  const fin = new Map<string, string>();
  let courante: TitreSection | null = null;
  let derniere: string | null = null;
  const clore = () => {
    if (courante && derniere) fin.set(derniere, courante.key);
  };
  for (const r of rangs) {
    if (estTitreSection(r)) {
      clore();
      courante = r;
      derniere = null;
      totaux.set(r.key, { titre: r.titre, totalHT: 0, totalTTC: 0 });
      continue;
    }
    const l = r as L;
    if (courante) {
      const t = totaux.get(courante.key)!;
      const m = montant(l);
      t.totalHT = Math.round((t.totalHT + m.totalHT) * 100) / 100;
      t.totalTTC = Math.round((t.totalTTC + m.totalTTC) * 100) / 100;
      derniere = l.key;
    }
  }
  clore();
  return { totaux, fin };
}

/** Champ de titre d'une section (en majuscules à l'affichage) et bouton de suppression (les lignes restent). */
export function ChampSection({ section, onChange, onSupprimer }: { section: TitreSection; onChange: (titre: string) => void; onSupprimer: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label="Titre de la section"
        placeholder="Titre de la section (ex. Freinage)"
        value={section.titre}
        maxLength={80}
        className="bg-background font-semibold uppercase tracking-wide placeholder:normal-case placeholder:font-normal placeholder:tracking-normal"
        onChange={(e) => onChange(e.target.value)}
      />
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Supprimer la section (les lignes restent)" title="Supprimer la section (les lignes restent)" onClick={onSupprimer}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
