"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PieceDescriptif } from "@/components/devis/descriptif-ligne";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

interface PieceTrouvee {
  id: string;
  reference: string;
  nom: string;
  stock: number;
}

const Tag = ({ children, titre }: { children: React.ReactNode; titre?: string }) => (
  <span title={titre} className="inline-block whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary">
    {children}
  </span>
);

/**
 * Colonne « Réf. » d'une ligne de devis ou de facture : la référence de la pièce du stock (une seule fois), les pièces
 * du forfait (tarif) et les pièces rattachées à la ligne (quantité modifiable, croix pour retirer, « + ajouter une réf. »).
 * Les pièces rattachées sont déduites du stock au même moment que les autres (× quantité de la ligne).
 */
export function ColonneRef({
  reference,
  piecesTarif = [],
  pieces = [],
  onPiecesChange,
  moment,
}: {
  /** Ligne « Pièce » du stock : sa référence. */
  reference?: string | null;
  /** Pièces comprises dans le forfait (tarif), en lecture seule. */
  piecesTarif?: { reference: string; nom: string; quantite: number }[];
  pieces?: PieceDescriptif[];
  /** Absent : pas d'ajout possible (ligne « Pièce »). */
  onPiecesChange?: (p: PieceDescriptif[]) => void;
  /** Moment où le stock est déduit (affiché au survol). */
  moment: string;
}) {
  const [recherche, setRecherche] = useState<string | null>(null);
  const [resultats, setResultats] = useState<PieceTrouvee[]>([]);
  const requete = useRef(0);

  useEffect(() => {
    if (recherche === null || recherche.trim().length < 2) return;
    const n = ++requete.current;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ items: PieceTrouvee[] }>(`/api/stock?q=${encodeURIComponent(recherche.trim())}`, "GET");
        if (n === requete.current) setResultats(r.items.slice(0, 6));
      } catch {
        if (n === requete.current) setResultats([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [recherche]);

  const vide = !reference && piecesTarif.length === 0 && pieces.length === 0;
  const proposes = recherche && recherche.trim().length >= 2 ? resultats.filter((r) => !pieces.some((p) => p.pieceId === r.id)) : [];

  return (
    <div className="space-y-1 text-xs" aria-label="Références">
      {reference && <Tag>{reference}</Tag>}
      {piecesTarif.map((p, i) => (
        <div key={`t${i}`} className="flex items-center gap-1" title={`${p.nom} : comprise dans le forfait, déduite du stock ${moment}`}>
          <Tag>{p.reference}</Tag>
          <span className="text-muted-foreground">×{p.quantite}</span>
        </div>
      ))}
      {pieces.map((p, i) => (
        <div key={p.pieceId} className="flex items-center gap-1" title={`${p.nom} : déduite du stock ${moment} (× quantité de la ligne)`}>
          <Tag>{p.reference}</Tag>
          <span className="text-muted-foreground">×</span>
          <input
            type="number"
            min={1}
            max={1000}
            step={1}
            inputMode="numeric"
            aria-label={`Quantité de ${p.reference}`}
            className="w-11 rounded border bg-background px-1 py-0.5 text-xs"
            value={p.quantite}
            onChange={(e) => {
              const q = Math.max(1, Math.min(1000, Math.trunc(Number(e.target.value) || 1)));
              onPiecesChange?.(pieces.map((x, j) => (j === i ? { ...x, quantite: q } : x)));
            }}
          />
          {onPiecesChange && (
            <button type="button" aria-label={`Ne plus déduire ${p.reference} du stock`} title="Retirer" className="rounded p-0.5 text-muted-foreground hover:bg-muted" onClick={() => onPiecesChange(pieces.filter((_, j) => j !== i))}>
              <X className="size-3" aria-hidden />
            </button>
          )}
        </div>
      ))}
      {vide && !onPiecesChange && <span className="text-muted-foreground">–</span>}
      {onPiecesChange &&
        (recherche === null ? (
          <button type="button" onClick={() => setRecherche("")} className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
            <Plus className="size-3" aria-hidden />
            ajouter une réf.
          </button>
        ) : (
          <div className="relative">
            <Input
              autoFocus
              aria-label="Rechercher une référence du stock"
              placeholder="Réf. ou nom…"
              className="h-7 text-xs"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setRecherche(null)}
              onBlur={() => setTimeout(() => setRecherche(null), 200)}
            />
            {proposes.length > 0 && (
              <ul role="listbox" aria-label="Pièces du stock" className="absolute z-20 mt-1 w-64 rounded-md border bg-popover p-1 shadow-md">
                {proposes.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-muted"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onPiecesChange([...pieces, { pieceId: p.id, reference: p.reference, nom: p.nom, quantite: 1 }]);
                        setRecherche(null);
                      }}
                    >
                      <span>
                        <b className="font-mono">{p.reference}</b> · {p.nom}
                      </span>
                      <span className={p.stock <= 0 ? "text-destructive" : "text-muted-foreground"}>stock {p.stock}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
    </div>
  );
}
