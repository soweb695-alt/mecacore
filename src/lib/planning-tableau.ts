/** Tableau de bord : « 3 jours » (vue work_week remplacée) ou « Semaine » du lundi au samedi (vue week remplacée). */
export type VueTableau = "work_week" | "week";

/** Cookie qui retient le dernier choix « 3 jours » / « Semaine » du planning du tableau de bord. */
export const COOKIE_VUE_TABLEAU = "mecacore_planning_tdb";
