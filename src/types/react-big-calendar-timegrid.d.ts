// Grille horaire interne de react-big-calendar (non typée) : sert aux vues « 3 jours » et « Semaine » du tableau de bord.
declare module "react-big-calendar/lib/TimeGrid" {
  import type { ComponentType } from "react";
  const TimeGrid: ComponentType<Record<string, unknown>>;
  export default TimeGrid;
}
