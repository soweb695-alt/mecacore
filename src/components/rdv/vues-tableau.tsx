"use client";

import { addDays, startOfDay, startOfWeek } from "date-fns";
import type { NavigateAction, TitleOptions, ViewStatic } from "react-big-calendar";
import TimeGrid from "react-big-calendar/lib/TimeGrid";

type VueProps = Record<string, unknown> & { date: Date };

/** Vue en colonnes horaires sur les jours donnés par `jours` (même grille que la vue Semaine du Planning). */
function vueJours(jours: (date: Date) => Date[], pas: number) {
  const Vue = (props: VueProps) => <TimeGrid {...props} range={jours(props.date)} eventOffset={15} />;
  const statiques: ViewStatic & { range: (date: Date) => Date[] } = {
    range: jours,
    navigate: (date: Date, action: NavigateAction) => (action === "PREV" ? addDays(date, -pas) : action === "NEXT" ? addDays(date, pas) : date),
    title: (date: Date, options: TitleOptions) => {
      const localizer = options.localizer as { format: (v: { start: Date; end: Date }, f: string) => string };
      const r = jours(date);
      return localizer.format({ start: r[0], end: r[r.length - 1] }, "dayRangeHeaderFormat");
    },
  };
  return Object.assign(Vue, statiques);
}

/** 3 jours à partir du jour affiché (dimanche compris). */
export const TroisJours = vueJours((d) => [0, 1, 2].map((i) => addDays(startOfDay(d), i)), 3);

/** Semaine du lundi au samedi. */
export const SemaineLunSam = vueJours((d) => {
  const lundi = startOfWeek(d, { weekStartsOn: 1 });
  return [0, 1, 2, 3, 4, 5].map((i) => addDays(lundi, i));
}, 7);
