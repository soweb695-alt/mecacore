import "server-only";

/**
 * Suggestions d'adresses françaises (Base Adresse Nationale, service public gratuit, sans compte) : service de
 * géocodage de l'IGN (data.geopf.fr), successeur d'api-adresse.data.gouv.fr (utilisé en secours).
 */
export interface AdresseSuggestion {
  /** Adresse complète, prête à être enregistrée : « 12 Rue des Lilas 69003 Lyon ». */
  label: string;
}

const SERVICES = ["https://data.geopf.fr/geocodage/search", "https://api-adresse.data.gouv.fr/search/"];

export async function rechercherAdresses(q: string): Promise<AdresseSuggestion[]> {
  const t = q.trim();
  if (t.length < 3) return [];
  for (const base of SERVICES) {
    try {
      const res = await fetch(`${base}?q=${encodeURIComponent(t)}&autocomplete=1&limit=6`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(4000) });
      if (!res.ok) continue;
      const corps = (await res.json()) as { features?: { properties?: { label?: unknown } }[] };
      const vus = new Set<string>();
      return (corps.features ?? []).flatMap((f) => {
        const label = typeof f.properties?.label === "string" ? f.properties.label.trim().slice(0, 250) : "";
        if (!label || vus.has(label)) return [];
        vus.add(label);
        return [{ label }];
      });
    } catch {
      /* service suivant */
    }
  }
  return [];
}
