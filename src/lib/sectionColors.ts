// One colour per section, shared by the schedule page, dashboard and Excel export.
import { SECTION_NAMES, CUSTOM_SECTION } from './master';

/**
 * Every standard section has its own colour, the same in every project (existing and new), whether or not
 * the PO section is switched on. No two standard sections share a colour.
 */
export const FIXED_SECTION_COLORS: Record<string, string> = {
  'project initiation & planning': '#f59e0b', // amber
  'land and site development': '#10b981', // emerald
  'engineering, design and drawings': '#06b6d4', // cyan
  'procurement & materials': '#8b5cf6', // violet
  'services and order placement': '#ec4899', // pink
  'civil and site execution': '#f97316', // orange
  'ohtl – overhead transmission line': '#3b82f6', // blue
  'statutory approvals & ceig inspection': '#ef4444', // red
  'grid connectivity – tangedco / nces': '#14b8a6', // teal
  'synchronization and commissioning': '#84cc16', // lime
};
/** Colours for any other section (custom, imported or older names): none of them repeats a standard colour. */
const EXTRA_COLORS = ['#e879f9', '#6366f1', '#eab308', '#0ea5e9', '#a78bfa', '#22c55e', '#d946ef', '#f43f5e', '#64748b', '#c2410c', '#0d9488', '#a16207'];
/** Kept for callers that need a list: the standard colours, then the extra ones. */
export const SECTION_PALETTE = [...new Set([...Object.values(FIXED_SECTION_COLORS), ...EXTRA_COLORS])];
const ORDER = [...SECTION_NAMES, CUSTOM_SECTION];

/** Sections in display order (website headings first, then the sheet's own headings in row order). */
export function orderSections(sections: string[]): string[] {
  return [...new Set(sections)].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
}

/** #rrggbb for a hue at 70% saturation / 50% lightness. */
function hueHex(h: number): string {
  const f = (n: number) => { const k = (n + h / 30) % 12; const v = 0.5 - 0.35 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(v * 255).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[-–—]/g, '–');

/** One different colour for every section of a project: fixed for the standard sections, unused extras for the rest. */
export function sectionColorMap(sections: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  const ordered = orderSections(sections);
  for (const s of ordered) {
    const c = FIXED_SECTION_COLORS[norm(s)];
    if (c && !used.has(c)) { out.set(s, c); used.add(c); }
  }
  let k = 0;
  for (const s of ordered) {
    if (out.has(s)) continue;
    let c = EXTRA_COLORS.find((x) => !used.has(x));
    if (!c) c = hueHex((k++ * 137.508) % 360); // very many sections: still distinct hues
    out.set(s, c);
    used.add(c);
  }
  return out;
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
