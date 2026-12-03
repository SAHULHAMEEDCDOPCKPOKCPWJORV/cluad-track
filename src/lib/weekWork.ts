// Last week and the week before: progress gained (overall and by section) and the activities worked on.
// Shared by the dashboard and the PDF report so both show the same figures.
import { addDays } from './calendar';
import type { ProgressHistory } from './schedule';
import { buildTimePhasedSCurve, type SCurveOptions, type SCurveResult } from './scurve';
import type { Activity } from './types';

export type WeekKind = 'Completed' | 'Started' | 'Updated';
export interface WeekItem { a: Activity; kind: WeekKind; date: string; note: string; week: 'last' | 'prev' }
export interface WeekWork {
  lastFrom: string; prevFrom: string; prevTo: string; today: string;
  /** overall actual / planned % at today-14, today-7 and today */
  A: [number, number, number]; P: [number, number, number];
  sections: { key: string; prev: number; last: number; actual: number; planned: number; forecast: string; baseline: string }[];
  items: WeekItem[];
  count: (week: 'last' | 'prev', kind: WeekKind) => number;
}

/** Value of a curve line on a date (the last checkpoint on or before it; 0 before the curve starts). */
export function valueAt(r: SCurveResult, d: string, key: 'planned' | 'actual'): number {
  let v = 0;
  for (const p of r.points) { if (p.date > d) break; const x = p[key]; if (x != null) v = x; }
  return v;
}

export function weekWork(acts: Activity[], opts: SCurveOptions, sectionKeys: string[], hist?: ProgressHistory): WeekWork {
  const today = opts.today;
  const w1 = addDays(today, -7), w2 = addDays(today, -14);
  const lastFrom = addDays(today, -6), prevFrom = addDays(today, -13), prevTo = w1;
  const o = { ...opts, extraDates: [w1, w2] };
  const all = buildTimePhasedSCurve(acts, o);
  const sections = sectionKeys.map((key) => {
    const r = buildTimePhasedSCurve(acts.filter((a) => a.section === key), o);
    const a1 = valueAt(r, w1, 'actual'), a0 = valueAt(r, w2, 'actual');
    return { key, prev: Math.max(0, a1 - a0), last: Math.max(0, r.actualToday - a1), actual: r.actualToday, planned: r.plannedToday, forecast: r.forecastDate, baseline: r.baselineTarget };
  });
  const inWin = (d: string | null | undefined, a: string, b: string) => !!d && d >= a && d <= b;
  const items: WeekItem[] = [];
  for (const a of acts) {
    for (const [from, to, week] of [[lastFrom, today, 'last'], [prevFrom, prevTo, 'prev']] as const) {
      if (Number(a.progressPercent) >= 100 && inWin(a.actualEndDate, from, to)) items.push({ a, kind: 'Completed', date: a.actualEndDate!, note: '100%', week });
      else if (inWin(a.actualStartDate, from, to)) items.push({ a, kind: 'Started', date: a.actualStartDate!, note: `${Number(a.progressPercent)}%`, week });
      else {
        const ev = (hist?.get(a.activityId) ?? []).filter((e) => inWin(e.date, from, to) && e.value > e.prev);
        // work finished before this week and only entered now is not this week's work
        const finishedEarlier = Number(a.progressPercent) >= 100 && !!a.actualEndDate && a.actualEndDate < from;
        if (ev.length && !finishedEarlier) items.push({ a, kind: 'Updated', date: ev[ev.length - 1].date, note: `${ev[0].prev}% -> ${ev[ev.length - 1].value}%`, week });
      }
    }
  }
  items.sort((x, y) => y.date.localeCompare(x.date));
  return {
    lastFrom, prevFrom, prevTo, today,
    A: [valueAt(all, w2, 'actual'), valueAt(all, w1, 'actual'), all.actualToday],
    P: [valueAt(all, w2, 'planned'), valueAt(all, w1, 'planned'), all.plannedToday],
    sections, items,
    count: (week, kind) => items.filter((i) => i.week === week && i.kind === kind).length,
  };
}
