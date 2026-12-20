"use client";

import { MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

/**
 * Champ adresse avec suggestions d'adresses françaises pendant la frappe (Base Adresse Nationale).
 * Un clic remplit l'adresse complète ; la saisie libre reste possible (adresse à l'étranger, lieu-dit…).
 * `nom` : pour un formulaire non contrôlé (lu avec FormData). `jeton` : formulaire d'inscription (sans connexion).
 * `superAdmin` : page Super Admin (session de la plateforme, sans garage).
 */
export function AdresseInput({
  id,
  value,
  onChange,
  nom,
  jeton,
  superAdmin,
  invalide,
  placeholder = "N°, rue, code postal, ville",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  nom?: string;
  jeton?: string;
  superAdmin?: boolean;
  invalide?: boolean;
  placeholder?: string;
}) {
  const [items, setItems] = useState<{ label: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [actif, setActif] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const q = value.trim();
    if (!open || q.length < 4) return;
    let annule = false;
    const t = setTimeout(async () => {
      try {
        const url = jeton
          ? `/api/public/adresse?jeton=${encodeURIComponent(jeton)}&q=${encodeURIComponent(q)}`
          : superAdmin
            ? `/api/super-admin/adresse?q=${encodeURIComponent(q)}`
            : `/api/integrations/adresse?q=${encodeURIComponent(q)}`;
        const r = await api<{ label: string }[]>(url, "GET");
        if (!annule) {
          setItems(r);
          setActif(-1);
        }
      } catch {
        if (!annule) setItems([]);
      }
    }, 250);
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [value, open, jeton, superAdmin]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const visibles = open && value.trim().length >= 4 ? items.filter((i) => i.label !== value.trim()) : [];
  const choisir = (label: string) => {
    onChange(label);
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <Input
        id={id}
        name={nom}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (!visibles.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActif((a) => Math.min(a + 1, visibles.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActif((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && actif >= 0) {
            e.preventDefault();
            choisir(visibles[actif].label);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visibles.length > 0}
        aria-controls={listId}
        aria-invalid={invalide || undefined}
        maxLength={250}
      />
      {visibles.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Adresses proposées" className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-popover p-1 text-sm shadow-lg">
          {visibles.map((a, i) => (
            <li key={a.label} role="option" aria-selected={i === actif}>
              <button type="button" className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-muted ${i === actif ? "bg-muted" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => choisir(a.label)}>
                <MapPin className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
