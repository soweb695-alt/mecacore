"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

interface PieceHit {
  id: string;
  reference: string;
  nom: string;
  stock: number;
  referenceCroisee?: string | null;
}

/**
 * Recherche du stock avec suggestions pendant la frappe : un clic sur une pièce filtre la liste sur sa référence.
 * Entrée lance la recherche du texte tapé (formulaire de la page).
 */
export function RechercheStock({ initial }: { initial?: string }) {
  const [q, setQ] = useState(initial ?? "");
  const [items, setItems] = useState<PieceHit[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    let annule = false;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ items: PieceHit[] }>(`/api/stock?q=${encodeURIComponent(q.trim())}`, "GET");
        if (!annule) setItems(r.items.slice(0, 10));
      } catch {
        if (!annule) setItems([]);
      }
    }, 200);
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [q, open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const visibles = q.trim().length >= 2 ? items : [];

  function choisir(p: PieceHit) {
    setQ(p.reference);
    setOpen(false);
    // Laisse React écrire la valeur dans le champ, puis lance la recherche du formulaire.
    setTimeout(() => input.current?.form?.requestSubmit(), 0);
  }

  return (
    <div ref={ref} className="relative w-80">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        ref={input}
        name="q"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder="Référence, nom, référence croisée, pneu…"
        aria-label="Rechercher une pièce"
        role="combobox"
        aria-expanded={open && visibles.length > 0}
        aria-controls={listId}
        autoComplete="off"
        maxLength={100}
        className="pl-8"
      />
      {open && visibles.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-80 w-[28rem] max-w-[90vw] overflow-auto rounded-lg border bg-popover p-1 text-sm shadow-lg">
          {visibles.map((p) => (
            <li key={p.id} role="option" aria-selected={false}>
              <button type="button" className="flex w-full justify-between gap-3 rounded-md px-2.5 py-2 text-left hover:bg-muted" onClick={() => choisir(p)}>
                <span>
                  <b>{p.reference}</b> · {p.nom}
                  {p.referenceCroisee && <span className="block text-xs text-muted-foreground">Équivalent de {p.referenceCroisee}</span>}
                </span>
                <span className={p.stock <= 0 ? "text-destructive" : "text-muted-foreground"}>stock {p.stock}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
