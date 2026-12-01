// Manpower Management (Civil & Site Execution): shared rules used by the page, the reports and the server.
//
// Activities are never copied: they come live from the Master Schedule. Only manpower numbers are stored,
// keyed by project + activity + date. Everything below is a pure function of that data.
import { addDays, toDate } from './calendar';
import type { Activity } from './types';

export interface MPDaily {
  activityId: string;
  date: string; // YYYY-MM-DD
  planned: number | null;
  actual: number | null;
  siteIncharge: string | null;
  remarks: string | null;
  /** Authorised work on a Sunday or an approved holiday. */
  offDayWork: boolean;
  activityName?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface MPActivitySetting {
  activityId: string;
  siteIncharge: string | null;
  /** Planned daily manpower (people per working day). A day's own planned value overrides it. */
  plannedManpower?: number | null;
  activityName?: string | null;
  sNo?: number | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export type HolidayStatus = 'pending' | 'approved' | 'rejected';
export interface CompanyHoliday {
  date: string;
  name: string;
  source: string; // 'Tamil Nadu public holiday' | 'Company'
  reference: string | null;
  status: HolidayStatus;
  createdBy?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface SiteIncharge {
  name: string;
  phone: string | null;
  active: boolean;
}

export const MAX_MANPOWER = 10000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Civil & Site Execution sections, by name: "CIVIL AND SITE EXECUTION", "Civil & Infrastructure Works", ... */
export function isManpowerSection(section: string | null | undefined): boolean {
  const s = String(section ?? '');
  return /civil/i.test(s) || /site\s*(and\s*|&\s*)?execution/i.test(s);
}

/** Civil & Site Execution activities of the Master Schedule, in Master Schedule order. */
export function manpowerActivities(acts: Activity[]): Activity[] {
  return acts.filter((a) => isManpowerSection(a.section)).sort((a, b) => a.sNo - b.sNo);
}

export const weekdayOf = (date: string) => WEEKDAYS[toDate(date).getUTCDay()];
export const isSunday = (date: string) => toDate(date).getUTCDay() === 0;
/** dd-mm-yyyy */
export const dmy = (date: string) => `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)}`;

/**
 * The days an activity runs, from its actual start to its actual end (Master Schedule).
 * Started but no actual end yet: up to today, marked open. Not started: no days.
 */
export function activityRange(a: Pick<Activity, 'actualStartDate' | 'actualEndDate'>, today: string): { start: string; end: string; open: boolean } | null {
  const s = a.actualStartDate;
  if (!s) return null;
  if (a.actualEndDate) return a.actualEndDate >= s ? { start: s, end: a.actualEndDate, open: false } : { start: s, end: s, open: false };
  return { start: s, end: today >= s ? today : s, open: true };
}

export type DayKind = 'work' | 'sunday' | 'holiday';
export interface DayRow {
  date: string;
  weekday: string;
  kind: DayKind;
  holidayName: string | null;
  record: MPDaily | null;
  /** Planned manpower for the day: the day's own value, else the activity's planned daily manpower (open days only). */
  planned: number | null;
  /** True when `planned` comes from the activity's planned daily manpower. */
  plannedFromActivity: boolean;
  /** Open for entry: a working day, or a Sunday / holiday marked as a work day. */
  open: boolean;
  /** The date is no longer inside the activity's actual dates (the schedule changed): kept for review. */
  outOfRange: boolean;
  /** Entry allowed without the off-day switch (ordinary working day). */
  normalEntry: boolean;
  isFuture: boolean;
}

/** Approved holidays only, by date. */
export function approvedHolidayMap(h: CompanyHoliday[]): Map<string, string> {
  return new Map(h.filter((x) => x.status === 'approved').map((x) => [x.date, x.name]));
}

export function dayKind(date: string, holidays: Map<string, string>): { kind: DayKind; holidayName: string | null } {
  const name = holidays.get(date) ?? null;
  if (name) return { kind: 'holiday', holidayName: name };
  return isSunday(date) ? { kind: 'sunday', holidayName: null } : { kind: 'work', holidayName: null };
}

/**
 * One row per calendar day of the activity (Sundays and holidays included, never skipped), plus any saved
 * records that now fall outside the activity's dates (flagged, never deleted).
 */
export function buildDays(a: Pick<Activity, 'actualStartDate' | 'actualEndDate'>, records: MPDaily[], holidays: Map<string, string>, today: string, defaultPlanned: number | null = null): DayRow[] {
  const byDate = new Map(records.map((r) => [r.date, r]));
  const plan = (rec: MPDaily | null, open: boolean, inRange: boolean) => {
    if (rec?.planned != null) return { planned: rec.planned, plannedFromActivity: false };
    if (inRange && open && defaultPlanned != null) return { planned: defaultPlanned, plannedFromActivity: true };
    return { planned: null, plannedFromActivity: false };
  };
  const out: DayRow[] = [];
  const range = activityRange(a, today);
  const seen = new Set<string>();
  if (range) {
    let guard = 0;
    for (let d = range.start; d <= range.end && guard < 1000; d = addDays(d, 1), guard++) {
      const k = dayKind(d, holidays);
      const rec = byDate.get(d) ?? null;
      const open = k.kind === 'work' || !!rec?.offDayWork;
      out.push({ date: d, weekday: weekdayOf(d), ...k, record: rec, ...plan(rec, open, true), open, outOfRange: false, normalEntry: k.kind === 'work', isFuture: d > today });
      seen.add(d);
    }
  }
  for (const r of records) {
    if (seen.has(r.date)) continue;
    const k = dayKind(r.date, holidays);
    const open = k.kind === 'work' || r.offDayWork;
    out.push({ date: r.date, weekday: weekdayOf(r.date), ...k, record: r, ...plan(r, open, false), open, outOfRange: true, normalEntry: false, isFuture: r.date > today });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

/** Manpower % = actual / planned × 100. null when it cannot be calculated (no plan, or nothing recorded). */
export function manpowerPct(planned: number | null | undefined, actual: number | null | undefined): number | null {
  if (planned == null || actual == null || !(planned > 0)) return null;
  const p = (actual / planned) * 100;
  return Number.isFinite(p) ? p : null;
}

export type Band = 'green' | 'orange' | 'red';
/** Green: 100% or above. Orange: 75% to below 100%. Red: below 75%. */
export function bandOf(p: number | null): Band | null {
  if (p == null) return null;
  return p >= 100 ? 'green' : p >= 75 ? 'orange' : 'red';
}
export const BAND_HEX: Record<Band, string> = { green: '#10b981', orange: '#f59e0b', red: '#ef4444' };
export const fmtPct = (p: number | null) => (p == null ? '—' : `${p.toFixed(1)}%`);

/**
 * Aggregation rule, used everywhere (activity, week, month, project):
 *  - Planned = sum of the planned daily manpower (man-days).
 *  - Actual  = sum of the actual daily manpower (man-days).
 *  - Manpower % = actual ÷ planned over the days where BOTH were entered and planned > 0,
 *    so days that are planned but not yet reported do not pull the percentage down.
 */
export interface Totals {
  planned: number;
  actual: number;
  pct: number | null;
  daysPlanned: number;
  daysReported: number;
  /** Average actual manpower per reported day (null when nothing is reported). */
  avgActual: number | null;
}
export function totalsOf(records: Pick<MPDaily, 'planned' | 'actual'>[]): Totals {
  let planned = 0, actual = 0, pP = 0, pA = 0, daysPlanned = 0, daysReported = 0;
  for (const r of records) {
    if (r.planned != null) { planned += r.planned; if (r.planned > 0) daysPlanned++; }
    if (r.actual != null) { actual += r.actual; daysReported++; }
    if (r.planned != null && r.planned > 0 && r.actual != null) { pP += r.planned; pA += r.actual; }
  }
  return { planned, actual, pct: pP > 0 ? (pA / pP) * 100 : null, daysPlanned, daysReported, avgActual: daysReported ? actual / daysReported : null };
}

/**
 * The day records used for every total: each day with numbers, its planned value being the day's own figure
 * or else the activity's planned daily manpower.
 */
export function dayRecords(days: DayRow[], activityId: string): MPDaily[] {
  const out: MPDaily[] = [];
  for (const d of days) {
    if (d.planned == null && !d.record) continue;
    const r = d.record;
    out.push({ activityId, date: d.date, planned: d.planned, actual: r?.actual ?? null, siteIncharge: r?.siteIncharge ?? null, remarks: r?.remarks ?? null, offDayWork: !!r?.offDayWork, activityName: r?.activityName ?? null });
  }
  return out;
}

/** Whole numbers as they are, others to one decimal: 5 → "5", 4.5 → "4.5", null → "—". */
export const fmtCount = (n: number | null | undefined) => (n == null ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(1));

export interface ActivityView {
  activity: Activity;
  days: DayRow[];
  totals: Totals;
  siteIncharge: string | null;
  /** Planned daily manpower set for the activity. */
  plannedManpower: number | null;
  range: { start: string; end: string; open: boolean } | null;
  /** Saved records outside the current actual dates (schedule changed). */
  flagged: number;
  active: boolean;
}

export function activityViews(acts: Activity[], daily: MPDaily[], settings: MPActivitySetting[], holidays: CompanyHoliday[], today: string): ActivityView[] {
  const hmap = approvedHolidayMap(holidays);
  const recs = new Map<string, MPDaily[]>();
  for (const r of daily) (recs.get(r.activityId) ?? recs.set(r.activityId, []).get(r.activityId)!).push(r);
  const set = new Map(settings.map((s) => [s.activityId, s]));
  return manpowerActivities(acts).map((a) => {
    const plannedManpower = set.get(a.activityId)?.plannedManpower ?? null;
    const days = buildDays(a, recs.get(a.activityId) ?? [], hmap, today, plannedManpower);
    const range = activityRange(a, today);
    return {
      activity: a,
      days,
      totals: totalsOf(dayRecords(days, a.activityId)),
      siteIncharge: set.get(a.activityId)?.siteIncharge ?? null,
      plannedManpower,
      range,
      flagged: days.filter((d) => d.outOfRange).length,
      active: !!range && range.start <= today && today <= range.end && Number(a.progressPercent) < 100,
    };
  });
}

/** Saved manpower whose activity is no longer in the Civil & Site Execution schedule (kept, shown for review). */
/** Actual Manpower / Day as shown: average of the daily actual entries, to one decimal. */
export function actualPerDay(v: Pick<ActivityView, 'totals'>): number | null {
  return v.totals.avgActual == null ? null : Math.round(v.totals.avgActual * 10) / 10;
}

/**
 * Activity Manpower % = Actual Manpower / Day ÷ Planned Manpower / Day × 100, from the two numbers shown on the sheet.
 * Without a planned manpower per day it falls back to the daily totals (Σ actual ÷ Σ planned over reported days).
 */
export function activityPct(v: Pick<ActivityView, 'plannedManpower' | 'totals'>): number | null {
  const a = actualPerDay(v);
  if (v.plannedManpower != null && v.plannedManpower > 0 && a != null) return (a / v.plannedManpower) * 100;
  return v.totals.pct;
}

export function orphanRecords(acts: Activity[], daily: MPDaily[]): MPDaily[] {
  const ids = new Set(manpowerActivities(acts).map((a) => a.activityId));
  return daily.filter((r) => !ids.has(r.activityId));
}

export interface Dashboard {
  planned: number;
  actual: number;
  pct: number | null;
  activeActivities: number;
  belowPlanned: number;
  siteIncharges: number;
}
export function dashboardOf(views: ActivityView[], incharges: SiteIncharge[]): Dashboard {
  const all = views.flatMap((v) => dayRecords(v.days, v.activity.activityId));
  const t = totalsOf(all);
  const names = new Set<string>();
  for (const v of views) {
    if (v.siteIncharge?.trim()) names.add(v.siteIncharge.trim().toLowerCase());
    for (const d of v.days) if (d.record?.siteIncharge?.trim()) names.add(d.record.siteIncharge.trim().toLowerCase());
  }
  for (const i of incharges) if (i.active && i.name.trim()) names.add(i.name.trim().toLowerCase());
  return {
    planned: t.planned,
    actual: t.actual,
    pct: t.pct,
    activeActivities: views.filter((v) => v.active).length,
    belowPlanned: views.filter((v) => { const p = activityPct(v); return p != null && p < 100; }).length,
    siteIncharges: names.size,
  };
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const dow = toDate(date).getUTCDay();
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

export interface PeriodRow extends Totals { key: string; label: string; from: string; to: string }
/** Daily records grouped by day, week (Monday–Sunday) or month. */
export function periodReport(records: MPDaily[], by: 'day' | 'week' | 'month'): PeriodRow[] {
  const groups = new Map<string, MPDaily[]>();
  for (const r of records) {
    const k = by === 'day' ? r.date : by === 'week' ? weekStart(r.date) : r.date.slice(0, 7);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, rs]) => {
    const from = by === 'month' ? `${k}-01` : k;
    const to = by === 'day' ? k : by === 'week' ? addDays(k, 6) : (() => { const d = toDate(`${k}-01`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10); })();
    const label = by === 'day' ? `${dmy(k)} ${weekdayOf(k).slice(0, 3)}` : by === 'week' ? `${dmy(from)} – ${dmy(to)}` : toDate(from).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    return { key: k, label, from, to, ...totalsOf(rs) };
  });
}

/** Clean, bounded manpower count from user input: null (blank) or a whole number 0..MAX_MANPOWER. */
export function cleanCount(v: unknown): number | null | 'invalid' {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n) || n < 0 || n > MAX_MANPOWER || Math.floor(n) !== n) return 'invalid';
  return n;
}
