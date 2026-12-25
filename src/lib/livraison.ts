import { ajouterJoursStr, jourParis } from "@/lib/time";

/** Livraison prévue d'une pièce commandée : « aujourd'hui », « demain », sinon « lun. 28/12 ». */
export function libelleLivraison(jour: string, aujourdhui = jourParis()): string {
  if (jour === aujourdhui) return "aujourd'hui";
  if (jour === ajouterJoursStr(aujourdhui, 1)) return "demain";
  const [y, m, d] = jour.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}
