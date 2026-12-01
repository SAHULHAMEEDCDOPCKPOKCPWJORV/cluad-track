// One colour per section, shared by the schedule page, dashboard and Excel export.
import { SECTION_NAMES, CUSTOM_SECTION } from './master';

export const SECTION_PALETTE = ['#10b981', '#06b6d4', '#10b981', '#8b5cf6', '#f43f5e', '#3b82f6', '#34d399', '#14b8a6', '#e879f9', '#84cc16', '#10b981', '#0ea5e9', '#ec4899', '#22c55e', '#6366f1'];
const ORDER = [...SECTION_NAMES, CUSTOM_SECTION];

/** Sections in display order (website headings first, then the sheet's own headings in row order). */
export function orderSections(sections: string[]): string[] {
  return [...new Set(sections)].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
}

export function sectionColorMap(sections: string[]): Map<string, string> {
  return new Map(orderSections(sections).map((s, i) => [s, SECTION_PALETTE[i % SECTION_PALETTE.length]]));
}

/** Mix a #rrggbb colour with white (amount 0 = colour, 1 = white). */
export function tint(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `#${c.map((v) => Math.round(v + (255 - v) * amount).toString(16).padStart(2, '0')).join('')}`;
}

type CurvePoint = { date: string; planned: number; actual: number | null; forecast: number | null };
export type DisplayPoint<T extends CurvePoint> = Omit<T, 'planned'> & { planned: number | null; /** a line ends on this date */ end?: boolean };

/**
 * For drawing: each line stops on the date it reaches 100% (planned at its finish date, forecast at the forecast
 * finish, actual when the work is complete) instead of running flat at 100% to the end of the chart.
 * Dates after the last line has ended are dropped.
 */
export function endLinesAtFinish<T extends CurvePoint>(curve: T[]): DisplayPoint<T>[] {
  const done = { planned: false, actual: false, forecast: false };
  const out = curve.map((q) => {
    const p: DisplayPoint<T> = { ...q };
    for (const k of ['planned', 'actual', 'forecast'] as const) {
      const v = q[k];
      if (done[k]) p[k] = null;
      else if (v != null && v >= 100) { done[k] = true; p.end = true; }
    }
    return p;
  });
  let last = out.length - 1;
  while (last > 0 && out[last].planned == null && out[last].actual == null && out[last].forecast == null) last--;
  return out.slice(0, last + 1);
}

/** Cuts a section S-curve where the section is finished, so the curve fills the chart. */
export function trimCurve<T extends { planned: number; actual: number | null; forecast: number | null }>(curve: T[], pad = 0): T[] {
  const first = (f: (p: T) => boolean) => curve.findIndex(f);
  const p = first((q) => q.planned >= 99.5);
  const a = first((q) => q.actual != null && q.actual >= 99.5);
  const f = first((q) => q.forecast != null && q.forecast >= 99.5);
  const lastActual = curve.reduce((m, q, i) => (q.actual != null ? i : m), -1);
  const ends = [p, a >= 0 ? a : lastActual, f].filter((i) => i >= 0);
  if (!ends.length || p < 0) return curve;
  return curve.slice(0, Math.min(curve.length, Math.max(...ends) + 1 + pad));
}
