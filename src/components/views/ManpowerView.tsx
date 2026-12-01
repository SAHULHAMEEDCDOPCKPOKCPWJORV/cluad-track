'use client';
// MANPOWER MANAGEMENT – Daily Manpower Planning & Actual Deployment – Civil and Site Execution.
// Activities come live from the Master Schedule (Civil & Site Execution sections only); only manpower numbers
// are stored here. Every change is saved automatically.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CalendarDays, Check, ListChecks, Lock, FileDown, FileSpreadsheet, HardHat, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { useApp } from '../AppShell';
import { PageHeader } from '../Brand';
import { Button, Card, Empty, Field, Input, Modal, Select, Spinner, tooltipStyle } from '../ui';
import { api, type ManpowerData, type ManpowerEntry } from '@/lib/api';
import { addDays, todayIso } from '@/lib/calendar';
import {
  activityViews, BAND_HEX, bandOf, dashboardOf, actualPerDay, activityPct, dayRecords, dmy, fmtCount, fmtPct, manpowerActivities, manpowerPct, orphanRecords, periodReport, totalsOf, weekdayOf,
  approvedHolidayMap, dayKind, type ActivityView, type CompanyHoliday, type DayRow, type MPDaily,
} from '@/lib/manpower';
import { TN_YEARS } from '@/lib/tnHolidays';

type Tab = 'summary' | 'timeline' | 'reports' | 'holidays';
type DayTypes = { work: boolean; sunday: boolean; holiday: boolean };
const PCT_CLS = (p: number | null) => (p == null ? 'text-slate-500' : undefined);
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

function PctBadge({ p }: { p: number | null }) {
  const b = bandOf(p);
  if (!b) return <span className="font-mono text-slate-500">—</span>;
  return <span className="inline-block min-w-[58px] rounded-md px-2 py-0.5 text-center font-mono text-xs font-bold text-white" style={{ background: BAND_HEX[b] }}>{fmtPct(p)}</span>;
}

/** Whole-number input that saves when you leave the field or press Enter. */
function NumCell({ value, disabled, onCommit, label, className, placeholder }: { value: number | null; disabled?: boolean; onCommit: (v: number | null) => void; label: string; className?: string; placeholder?: string }) {
  const [v, setV] = useState(value == null ? '' : String(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setV(value == null ? '' : String(value)); setBad(false); }, [value]);
  const commit = () => {
    const t = v.trim();
    if (t === '' ? value == null : Number(t) === value) return;
    if (t !== '' && (!/^\d+$/.test(t) || Number(t) > 10000)) { setBad(true); return; }
    setBad(false);
    onCommit(t === '' ? null : Number(t));
  };
  return (
    <input aria-label={label} inputMode="numeric" disabled={disabled} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setV(value == null ? '' : String(value)); }}
      className={clsx('w-full rounded border bg-dark-950 px-1 py-1 text-center font-mono text-xs text-white placeholder:text-slate-600 focus:border-brand-blue focus:outline-none disabled:cursor-not-allowed disabled:opacity-40', bad ? 'border-rose-500' : 'border-dark-600', className)} />
  );
}

function TextCell({ value, disabled, onCommit, placeholder, list, label }: { value: string | null; disabled?: boolean; onCommit: (v: string | null) => void; placeholder?: string; list?: string; label: string }) {
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  return (
    <input aria-label={label} list={list} disabled={disabled} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
      onBlur={() => { const t = v.trim(); if (t !== (value ?? '')) onCommit(t || null); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className="w-full rounded border border-dark-600 bg-dark-950 px-2 py-1 text-xs text-white placeholder:text-slate-600 focus:border-brand-blue focus:outline-none disabled:opacity-50" />
  );
}

export default function ManpowerView() {
  const { project, activities, user, toast, setView } = useApp();
  const [data, setData] = useState<ManpowerData | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [daily, setDaily] = useState<MPDaily[]>([]);
  const [tab, setTab] = useState<Tab>('summary');
  const [search, setSearch] = useState('');
  const [actFilter, setActFilter] = useState('');
  const [incFilter, setIncFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [types, setTypes] = useState<DayTypes>({ work: true, sunday: true, holiday: true });
  const [detail, setDetail] = useState<string | null>(null);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const pending = useRef(new Map<string, ManpowerEntry>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pid = project?.id ?? '';

  const load = useCallback(async () => {
    if (!pid) return;
    setLoadErr('');
    try {
      const d = await api.manpower(pid);
      setData(d);
      setDaily(d.daily);
    } catch (e) {
      setLoadErr((e as Error).message);
    }
  }, [pid]);
  useEffect(() => { setData(null); void load(); }, [load]);

  const today = data?.today ?? todayIso();
  const canEdit = !!data?.canEdit && user.canEdit;
  const holidays = data?.holidays ?? [];
  // Live from the Master Schedule open in the app (falls back to the server copy): renames and new actual dates show at once.
  const civil = useMemo(() => manpowerActivities(activities.length ? activities : data?.activities ?? []), [activities, data?.activities]);
  const views = useMemo(() => (data ? activityViews(civil, daily, data.settings, holidays, today) : []), [civil, daily, data, holidays, today]);
  const orphans = useMemo(() => (data ? orphanRecords(civil, daily) : []), [civil, daily, data]);
  const incharges = useMemo(() => {
    const s = new Set<string>();
    for (const i of data?.incharges ?? []) if (i.active) s.add(i.name);
    for (const v of views) { if (v.siteIncharge) s.add(v.siteIncharge); for (const d of v.days) if (d.record?.siteIncharge) s.add(d.record.siteIncharge); }
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [data?.incharges, views]);

  // Filters: activity, search, site incharge, date range and day type.
  const filtered: ActivityView[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    const inc = incFilter.toLowerCase();
    return views
      .filter((v) => (!actFilter || v.activity.activityId === actFilter) && (!q || v.activity.activityName.toLowerCase().includes(q) || String(v.activity.sNo) === q))
      .filter((v) => !inc || (v.siteIncharge ?? '').toLowerCase() === inc || v.days.some((d) => (d.record?.siteIncharge ?? '').toLowerCase() === inc))
      .map((v) => {
        const days = v.days.filter((d) => (!from || d.date >= from) && (!to || d.date <= to) && types[d.kind]
          && (!inc || (v.siteIncharge ?? '').toLowerCase() === inc || (d.record?.siteIncharge ?? '').toLowerCase() === inc));
        return { ...v, days, totals: totalsOf(dayRecords(days, v.activity.activityId)) };
      });
  }, [views, search, actFilter, incFilter, from, to, types]);
  const dash = useMemo(() => dashboardOf(filtered, data?.incharges ?? []), [filtered, data?.incharges]);
  const filtering = !!(search || actFilter || incFilter || from || to || !types.work || !types.sunday || !types.holiday);
  const flagged = views.reduce((n, v) => n + v.flagged, 0);

  // ── autosave ──
  const flush = useCallback(async () => {
    if (!pid || !pending.current.size) return;
    const entries = [...pending.current.values()];
    pending.current.clear();
    setSaving('saving');
    try {
      const r = await api.saveManpower(pid, entries);
      setDaily((cur) => { const m = new Map(cur.map((x) => [`${x.activityId}|${x.date}`, x])); for (const s of r.saved) m.set(`${s.activityId}|${s.date}`, s); return [...m.values()]; });
      setSaving('saved');
    } catch (e) {
      setSaving('error');
      toast((e as Error).message, 'err');
      void load(); // put back what is really saved
    }
  }, [pid, toast, load]);
  const queue = useCallback((e: ManpowerEntry) => {
    const k = `${e.activityId}|${e.date}`;
    pending.current.set(k, { ...(pending.current.get(k) ?? {}), ...e });
    // show it immediately
    setDaily((cur) => {
      const i = cur.findIndex((x) => x.activityId === e.activityId && x.date === e.date);
      const base: MPDaily = i >= 0 ? cur[i] : { activityId: e.activityId, date: e.date, planned: null, actual: null, siteIncharge: null, remarks: null, offDayWork: false };
      const next = { ...base, ...Object.fromEntries(Object.entries(e).filter(([kk]) => kk !== 'activityId' && kk !== 'date')) } as MPDaily;
      return i >= 0 ? cur.map((x, j) => (j === i ? next : x)) : [...cur, next];
    });
    setSaving('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 600);
  }, [flush]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); void flush(); }, [flush]);

  /** Planned daily manpower and site incharge of an activity (saved at once). */
  const setActivity = async (activityId: string, patch: { siteIncharge?: string | null; plannedManpower?: number | null }) => {
    const prev = data;
    setData((d) => {
      if (!d) return d;
      const cur = d.settings.find((x) => x.activityId === activityId) ?? { activityId, siteIncharge: null, plannedManpower: null };
      return { ...d, settings: [...d.settings.filter((x) => x.activityId !== activityId), { ...cur, ...patch }] };
    });
    setSaving('saving');
    try {
      await api.setActivityManpower(pid, activityId, patch);
      setSaving('saved');
    } catch (e) {
      setData(prev);
      setSaving('error');
      toast((e as Error).message, 'err');
    }
  };

  const exportCtx = () => ({
    project: data!.project, today, dashboard: dash, views: filtered, holidays,
    scope: filtering ? [from || to ? `${from ? dmy(from) : 'start'} to ${to ? dmy(to) : 'end'}` : '', actFilter ? 'one activity' : '', incFilter ? `site incharge ${incFilter}` : '', !types.work || !types.sunday || !types.holiday ? `day types: ${(Object.keys(types) as (keyof DayTypes)[]).filter((k) => types[k]).join(', ')}` : '', search ? `search "${search}"` : ''].filter(Boolean).join(' · ') : 'All Civil & Site Execution activities, all dates',
  });
  const [busyExport, setBusyExport] = useState<'' | 'xlsx' | 'pdf'>('');
  const doExport = async (kind: 'xlsx' | 'pdf') => {
    setBusyExport(kind);
    try {
      const m = await import('@/lib/manpowerExport');
      await (kind === 'xlsx' ? m.exportManpowerExcel(exportCtx()) : m.exportManpowerPdf(exportCtx()));
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusyExport(''); }
  };

  if (!project) return null;
  if (loadErr) return <Empty icon={<AlertTriangle className="h-8 w-8" />} title="Manpower could not be loaded" text={loadErr} action={<Button onClick={() => void load()}><RefreshCw className="h-4 w-4" />Try again</Button>} />;
  if (!data) return <Spinner label="Loading manpower…" />;

  const detailView = detail ? views.find((v) => v.activity.activityId === detail) ?? null : null;

  return (
    <div className="space-y-4">
      <PageHeader title="MANPOWER MANAGEMENT" subtitle="Daily Manpower Planning & Actual Deployment – Civil and Site Execution."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx('text-xs', saving === 'error' ? 'text-rose-400' : 'text-slate-400')}>
              {saving === 'saving' ? 'Saving…' : saving === 'saved' ? <span className="inline-flex items-center gap-1 text-emerald-300"><Check className="h-3.5 w-3.5" />All changes saved</span> : saving === 'error' ? 'Not saved' : canEdit ? 'Changes save automatically' : 'View only'}
            </span>
            {user.canExport && <>
              <Button variant="outline" size="sm" loading={busyExport === 'xlsx'} onClick={() => void doExport('xlsx')}><FileSpreadsheet className="h-4 w-4" />Excel</Button>
              <Button variant="outline" size="sm" loading={busyExport === 'pdf'} onClick={() => void doExport('pdf')}><FileDown className="h-4 w-4" />PDF</Button>
            </>}
          </div>
        } />

      {/* Dashboard summary: always from saved records (and the filters below). */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          { l: 'Total Planned Manpower', v: dash.planned.toLocaleString('en-IN'), s: 'man-days', c: 'text-sky-300' },
          { l: 'Total Actual Manpower', v: dash.actual.toLocaleString('en-IN'), s: 'man-days', c: 'text-emerald-300' },
          { l: 'Overall Manpower Availability', v: fmtPct(dash.pct), s: 'actual ÷ planned', c: '', color: bandOf(dash.pct) ? BAND_HEX[bandOf(dash.pct)!] : undefined },
          { l: 'Active Activities', v: String(dash.activeActivities), s: 'running today', c: 'text-white' },
          { l: 'Below Planned Manpower', v: String(dash.belowPlanned), s: 'activities under 100%', c: dash.belowPlanned ? 'text-rose-300' : 'text-white' },
          { l: 'Total Site Incharges', v: String(dash.siteIncharges), s: 'assigned', c: 'text-violet-300' },
        ].map((t) => (
          <div key={t.l} className="rounded-xl border border-dark-700 bg-[#0b111c] px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t.l}</div>
            <div className={clsx('mt-1 font-mono text-2xl font-bold', t.c)} style={t.color ? { color: t.color } : undefined}>{t.v}</div>
            <div className="text-[11px] text-slate-500">{t.s}{filtering ? ' · filtered' : ''}</div>
          </div>
        ))}
      </div>

      {(flagged > 0 || orphans.length > 0) && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="mr-1.5 inline h-4 w-4" />
          {flagged > 0 && <>{flagged} saved day record{flagged === 1 ? ' is' : 's are'} outside the activity&apos;s current actual dates (the Master Schedule changed). They are kept and marked <b>Review</b> in the daily view. </>}
          {orphans.length > 0 && <>{orphans.length} saved record{orphans.length === 1 ? ' belongs' : 's belong'} to activities no longer in Civil &amp; Site Execution ({[...new Set(orphans.map((o) => o.activityName || o.activityId))].slice(0, 4).join(', ')}). They are kept and included in the Excel export.</>}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-dark-700 bg-dark-900/80 p-3">
        <Field label="Project">
          <div className="flex items-center gap-2"><span className="max-w-[220px] truncate rounded-lg border border-dark-600 bg-dark-950 px-3 py-2 text-sm font-semibold text-white">{data.project.name}</span>
            <Button variant="ghost" size="sm" onClick={() => setView('projects')}>Change</Button></div>
        </Field>
        <Field label="Search"><div className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" /><Input className="w-48 pl-8" placeholder="Activity or S.No" value={search} onChange={(e) => setSearch(e.target.value)} /></div></Field>
        <Field label="Activity"><Select value={actFilter} onChange={(e) => setActFilter(e.target.value)} className="w-56"><option value="">All activities ({views.length})</option>{views.map((v) => <option key={v.activity.activityId} value={v.activity.activityId}>{v.activity.sNo}. {v.activity.activityName}</option>)}</Select></Field>
        <Field label="Site Incharge"><Select value={incFilter} onChange={(e) => setIncFilter(e.target.value)} className="w-44"><option value="">All</option>{incharges.map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
        <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Days">
          <div className="flex gap-1">
            {([['work', 'Working days'], ['sunday', 'Sundays'], ['holiday', 'Holidays']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTypes((t) => ({ ...t, [k]: !t[k] }))} className={clsx('rounded-md border px-2.5 py-2 text-xs font-semibold', types[k] ? (k === 'work' ? 'border-brand-blue/60 bg-brand-blue/15 text-sky-200' : 'border-rose-400/60 bg-rose-500/15 text-rose-200') : 'border-dark-600 text-slate-500')}>{l}</button>
            ))}
          </div>
        </Field>
        {filtering && <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setActFilter(''); setIncFilter(''); setFrom(''); setTo(''); setTypes({ work: true, sunday: true, holiday: true }); }}><X className="h-4 w-4" />Clear filters</Button>}
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-dark-700 bg-dark-900 p-1">
        {([['summary', 'Manpower Sheet'], ['timeline', 'Daily Timeline (P / A)'], ['reports', 'Reports'], ['holidays', 'Holiday Calendar & Site Incharges']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={clsx('rounded-lg px-4 py-2 text-sm font-semibold', tab === k ? 'bg-brand-blue text-white' : 'text-slate-400 hover:text-white')}>{l}</button>
        ))}
      </div>

      {!views.length ? (
        <Empty icon={<HardHat className="h-8 w-8" />} title="No Civil & Site Execution activities" text="This project's Master Schedule has no activity in a Civil or Site Execution section yet. Activities appear here automatically when they are added there." />
      ) : tab === 'summary' ? (
        <ManpowerSheet views={filtered} canEdit={canEdit} today={today} from={from} to={to} holidays={holidays} queue={queue} onActivity={(id, p) => void setActivity(id, p)} onOpen={setDetail} />
      ) : tab === 'timeline' ? (
        <Timeline views={filtered} canEdit={canEdit} today={today} from={from} to={to} holidays={holidays} queue={queue} onOpen={setDetail} />
      ) : tab === 'reports' ? (
        <Reports views={filtered} />
      ) : (
        <HolidaysAndIncharges data={data} reload={load} />
      )}

      <datalist id="mp-incharges">{incharges.map((n) => <option key={n} value={n} />)}</datalist>
      {detailView && <DayDetail view={detailView} canEdit={canEdit} today={today} queue={queue} onClose={() => setDetail(null)} />}
    </div>
  );
}

// ───────────────────────── Manpower Sheet (activity summary + daily grid, type straight in) ─────────────────────────
// S.No, Activity, Actual Start Date and Actual End Date come from the Master Schedule (Civil & Site Execution) and are
// never edited here. The day columns run from the earliest actual start to the latest actual end of the activities.
// Planned manpower, site incharge and each day's actual manpower are typed straight into the grid.

const GRID = 'mp-grid';
/** Move the cursor to another cell of the grid (Enter / arrow keys). */
function focusCell(r: number, c: number) {
  const el = document.querySelector<HTMLInputElement>(`input[data-grid="${GRID}"][data-r="${r}"][data-c="${c}"]`);
  if (el && !el.disabled) el.focus();
}

/** A grid cell you type into directly. Saves on Enter, Tab or leaving the cell; Esc undoes. */
function GridInput({ kind, value, disabled, onCommit, label, r, c, className, placeholder, list, title }: {
  kind: 'number' | 'text'; value: number | string | null; disabled?: boolean; onCommit: (v: number | string | null) => void; label: string;
  r: number; c: number; className?: string; placeholder?: string; list?: string; title?: string;
}) {
  const shown = value == null ? '' : String(value);
  const [v, setV] = useState(shown);
  const [bad, setBad] = useState(false);
  useEffect(() => { setV(shown); setBad(false); }, [shown]);
  const commit = (): boolean => {
    const t = v.trim();
    if (kind === 'number') {
      if (t !== '' && (!/^\d+$/.test(t) || Number(t) > 10000)) { setBad(true); return false; }
      const n = t === '' ? null : Number(t);
      if (n !== value) onCommit(n);
    } else {
      const n = t ? t.slice(0, 80) : null;
      if (n !== (value ?? null)) onCommit(n);
    }
    setBad(false);
    return true;
  };
  return (
    <input data-grid={GRID} data-r={r} data-c={c} aria-label={label} title={bad ? 'Whole number from 0 to 10000' : title} list={list}
      inputMode={kind === 'number' ? 'numeric' : undefined} disabled={disabled} value={v} placeholder={placeholder}
      onChange={(e) => { setV(e.target.value); setBad(false); }} onFocus={(e) => e.currentTarget.select()} onBlur={() => { if (!commit()) setV(shown); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { setV(shown); setBad(false); return; }
        const down = e.key === 'Enter' || e.key === 'ArrowDown';
        if (down || e.key === 'ArrowUp') { e.preventDefault(); if (commit()) focusCell(r + (down ? 1 : -1), c); }
      }}
      className={clsx('block h-9 w-full bg-transparent px-2 text-[13px] text-white outline-none placeholder:text-slate-600',
        'focus:bg-brand-blue/15 focus:ring-2 focus:ring-inset focus:ring-brand-blue disabled:cursor-not-allowed disabled:text-slate-500',
        kind === 'number' ? 'text-center font-mono' : 'text-left', bad && 'bg-rose-500/20 ring-2 ring-inset ring-rose-500', className)} />
  );
}

const cellB = 'border-b border-r border-slate-600/70';
/** Cells you can type into are lighter than the locked ones. */
const editBg = 'bg-[#1c2a45]';

function DayCell({ activityId, activityName, day, canEdit, today, queue, r, c }: { activityId: string; activityName: string; day: DayRow | undefined; canEdit: boolean; today: string; queue: (e: ManpowerEntry) => void; r: number; c: number }) {
  if (!day) return <td className={clsx(cellB, 'bg-[#0b111c] text-center text-xs text-slate-600')} title="Outside this activity's actual dates">-</td>;
  const off = day.kind !== 'work';
  const actual = day.record?.actual ?? null;
  const name = day.kind === 'sunday' ? 'SUNDAY' : day.holidayName;
  if (!day.open) {
    return (
      <td className={clsx(cellB, 'bg-rose-500/20 text-center')} title={`${name}: closed${canEdit && day.date <= today ? '. Click + to open it as a work day.' : ''}`}>
        <div className="flex h-9 items-center justify-center gap-1 text-[11px] font-semibold text-rose-200">
          {actual != null ? <span className="font-mono text-[13px]">{actual}</span> : <span>{day.kind === 'sunday' ? 'SUN' : 'HOL'}</span>}
          {canEdit && day.date <= today && (
            <button aria-label={`Open ${name} ${dmy(day.date)} as a work day for ${activityName}`} onClick={() => queue({ activityId, date: day.date, offDayWork: true })}
              className="rounded border border-rose-400/60 px-1 leading-4 text-rose-100 hover:bg-rose-500/40"><Plus className="h-3 w-3" /></button>
          )}
        </div>
      </td>
    );
  }
  const future = day.date > today;
  const p = manpowerPct(day.planned, actual);
  const b = bandOf(p);
  return (
    <td className={clsx(cellB, 'p-0', off ? 'bg-rose-500/25' : day.outOfRange ? 'bg-amber-500/15' : !canEdit || day.date > today ? 'bg-[#141d2e]' : editBg)}>
      <GridInput kind="number" r={r} c={c} label={`Actual manpower ${activityName} ${dmy(day.date)}`} value={actual} disabled={!canEdit || future}
        placeholder={future ? '' : undefined}
        title={future ? 'Future date: actual manpower is entered on the day' : `${dmy(day.date)} · planned ${fmtCount(day.planned)}${p != null ? ` · ${fmtPct(p)}` : ''}`}
        className={b === 'red' ? 'text-rose-300' : b === 'orange' ? 'text-amber-200' : undefined}
        onCommit={(val) => queue({ activityId, date: day.date, actual: val as number | null })} />
    </td>
  );
}

const MAX_DAYS = 400;
const W_SNO = 56;
const W_ACT = 250;

function ManpowerSheet({ views, canEdit, today, from, to, holidays, queue, onActivity, onOpen }: {
  views: ActivityView[]; canEdit: boolean; today: string; from: string; to: string; holidays: CompanyHoliday[];
  queue: (e: ManpowerEntry) => void; onActivity: (id: string, patch: { siteIncharge?: string | null; plannedManpower?: number | null }) => void; onOpen: (id: string) => void;
}) {
  const hmap = useMemo(() => approvedHolidayMap(holidays), [holidays]);
  // Day columns: earliest actual start → latest actual end of the activities shown (inside the From/To filter).
  const span = useMemo(() => {
    let s = '', e = '';
    for (const v of views) if (v.range) { if (!s || v.range.start < s) s = v.range.start; if (!e || v.range.end > e) e = v.range.end; }
    if (!s) return null;
    if (from && from > s) s = from;
    if (to && to < e) e = to;
    return s <= e ? { start: s, end: e } : null;
  }, [views, from, to]);
  const dates = useMemo(() => { const out: string[] = []; if (span) for (let d = span.start; d <= span.end && out.length < MAX_DAYS; d = addDays(d, 1)) out.push(d); return out; }, [span]);
  const kinds = useMemo(() => dates.map((d) => ({ d, ...dayKind(d, hmap) })), [dates, hmap]);
  const scroller = useRef<HTMLDivElement>(null);
  const goTo = useCallback((d: string) => {
    const box = scroller.current;
    const th = box?.querySelector<HTMLElement>(`th[data-date="${d}"]`);
    if (box && th) box.scrollLeft = Math.max(0, th.offsetLeft - W_SNO - W_ACT - 40);
  }, []);
  const target = dates.includes(today) ? today : dates.length && today > dates[dates.length - 1] ? dates[dates.length - 1] : '';
  useEffect(() => { if (target) goTo(target); }, [target, goTo]);

  const dayTotals = useMemo(() => dates.map((d) => {
    let a = 0, any = false;
    for (const v of views) { const day = v.days.find((x) => x.date === d); if (day?.record?.actual != null) { a += day.record.actual; any = true; } }
    return any ? a : null;
  }), [dates, views]);

  const thBase = 'sticky top-0 z-20 border-b border-r border-[#2d4c84] px-2 py-2 text-[12px] font-bold text-white';
  const th = clsx(thBase, 'bg-[#14305e]');
  const stickySno = { left: 0, width: W_SNO, minWidth: W_SNO };
  const stickyAct = { left: W_SNO, width: W_ACT, minWidth: W_ACT };
  const lock = <Lock className="ml-1 inline h-3 w-3 opacity-70" aria-label="From Master Schedule" />;
  const lockedTd = clsx(cellB, 'whitespace-nowrap bg-[#101826] px-3 text-center font-mono text-[13px] text-white');

  return (
    <Card bodyClass="p-0" title="Manpower Sheet"
      subtitle={span
        ? `Days from ${dmy(span.start)} to ${dmy(span.end)} (${dates.length} days), from the activities' actual start and end dates. Type straight into any lighter-blue cell; it saves automatically.`
        : 'Day columns appear when Civil & Site Execution activities have actual start dates in the Master Schedule.'}
      right={dates.length > 0 && <div className="flex items-center gap-1.5">
        <Input type="date" aria-label="Go to date" min={span?.start} max={span?.end} onChange={(e) => e.target.value && goTo(e.target.value)} />
        <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => goTo(dates[0])}>First day</Button>
        {target && <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => goTo(target)}>Today</Button>}
        <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => goTo(dates[dates.length - 1])}>Last day</Button>
      </div>}>
      {dates.length >= MAX_DAYS && <div className="px-4 py-2 text-xs text-amber-300">Showing the first {MAX_DAYS} days. Use From / To above to see later dates.</div>}
      <div ref={scroller} className="max-h-[72vh] overflow-auto">
        <table className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className={clsx(th, 'sticky left-0 z-40 text-center')} style={stickySno}>S.No{lock}</th>
              <th className={clsx(th, 'sticky z-40 text-left')} style={stickyAct}>Activity{lock}</th>
              <th className={clsx(th, 'min-w-[118px] whitespace-nowrap text-center')}>Actual Start Date{lock}</th>
              <th className={clsx(th, 'min-w-[118px] whitespace-nowrap text-center')}>Actual End Date{lock}</th>
              <th className={clsx(th, 'min-w-[92px] text-center')} title="Planned people per working day">Planned Manpower / Day</th>
              <th className={clsx(th, 'min-w-[86px] text-center')} title="Average of the daily actual entries">Actual Manpower / Day</th>
              <th className={clsx(th, 'min-w-[104px] text-center')} title="Actual Manpower / Day ÷ Planned Manpower / Day × 100">Manpower Percentage</th>
              <th className={clsx(th, 'min-w-[170px] whitespace-nowrap text-left')}>Site Incharge Name</th>
              {kinds.map((k) => (
                <th key={k.d} data-date={k.d} title={`${weekdayOf(k.d)} ${dmy(k.d)}${k.holidayName ? ` · ${k.holidayName}` : k.kind === 'sunday' ? ' · SUNDAY' : ''}`}
                  className={clsx(thBase, 'min-w-[88px] whitespace-nowrap text-center', k.kind !== 'work' ? 'bg-rose-700' : 'bg-[#14305e]', k.d === today && 'ring-2 ring-inset ring-emerald-400')}>
                  {k.kind === 'holiday' ? 'HOL' : weekdayOf(k.d).slice(0, 3)} <span className="font-mono">{k.d.slice(8, 10)}-{k.d.slice(5, 7)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {views.map((v, r) => {
              const a = v.activity;
              const m = new Map(v.days.map((d) => [d.date, d]));
              const pct = activityPct(v);
              const red = bandOf(pct) === 'red';
              const rowBg = red ? 'bg-[#2a2217]' : 'bg-[#101826]';
              return (
                <tr key={a.activityId}>
                  <td className={clsx(cellB, rowBg, 'sticky left-0 z-10 text-center font-mono text-xs text-slate-300')} style={stickySno}>{a.sNo}</td>
                  <td className={clsx(cellB, rowBg, 'sticky z-10 px-2 py-1')} style={stickyAct}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-white" title={a.activityName}>{a.activityName}</span>
                      <button onClick={() => onOpen(a.activityId)} title="Day-by-day list: planned per day, remarks, site incharge per day" className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-dark-700 hover:text-sky-300"><ListChecks className="h-4 w-4" /></button>
                    </div>
                    {!v.range && <div className="text-[10px] text-slate-500" title="No actual start date in the Master Schedule yet">Not started</div>}
                    {v.flagged > 0 && <div className="text-[10px] text-amber-300">{v.flagged} day record(s) to review</div>}
                  </td>
                  <td className={clsx(lockedTd, rowBg)}>{v.range ? dmy(v.range.start) : '—'}</td>
                  <td className={clsx(lockedTd, rowBg)}>{v.range ? (v.range.open ? <span title="No actual end date yet in the Master Schedule">In progress</span> : dmy(v.range.end)) : '—'}</td>
                  <td className={clsx(cellB, canEdit ? editBg : 'bg-[#141d2e]', 'p-0')}>
                    <GridInput kind="number" r={r} c={0} label={`Planned manpower ${a.activityName}`} value={v.plannedManpower} disabled={!canEdit} className="text-sky-200"
                      onCommit={(val) => onActivity(a.activityId, { plannedManpower: val as number | null })} />
                  </td>
                  <td className={clsx(cellB, rowBg, 'text-center font-mono text-[13px] text-emerald-200')} title="Average of the daily actual entries">{fmtCount(actualPerDay(v))}</td>
                  <td className={clsx(cellB, rowBg, 'px-1 text-center')} title={v.plannedManpower ? `${fmtCount(actualPerDay(v))} ÷ ${v.plannedManpower} × 100` : undefined}><PctBadge p={pct} /></td>
                  <td className={clsx(cellB, canEdit ? editBg : 'bg-[#141d2e]', 'p-0')}>
                    <GridInput kind="text" r={r} c={1} list="mp-incharges" label={`Site incharge ${a.activityName}`} value={v.siteIncharge} disabled={!canEdit} className="text-violet-200" placeholder={canEdit ? 'Type name' : ''}
                      onCommit={(val) => onActivity(a.activityId, { siteIncharge: val as string | null })} />
                  </td>
                  {dates.map((d, i) => <DayCell key={d} r={r} c={2 + i} activityId={a.activityId} activityName={a.activityName} day={m.get(d)} canEdit={canEdit} today={today} queue={queue} />)}
                </tr>
              );
            })}
            {dates.length > 0 && <>
              <tr>
                <td className={clsx(cellB, 'sticky left-0 z-10 bg-[#0f1b33] text-center')} style={stickySno} />
                <td className={clsx(cellB, 'sticky z-10 bg-[#0f1b33] px-2 py-2 text-[13px] font-bold text-sky-200')} style={stickyAct}>Total actual manpower (day)</td>
                <td colSpan={6} className={clsx(cellB, 'bg-[#0f1b33]')} />
                {dayTotals.map((t, i) => <td key={dates[i]} className={clsx(cellB, 'bg-[#0f1b33] text-center font-mono text-[13px] font-bold text-emerald-200', kinds[i].kind !== 'work' && 'bg-rose-500/20')}>{t ?? ''}</td>)}
              </tr>
              {kinds.some((k) => k.kind === 'sunday') && (
                <tr>
                  <td className={clsx(cellB, 'sticky left-0 z-10 bg-[#2a1520] text-center text-rose-300')} style={stickySno}>-</td>
                  <td className={clsx(cellB, 'sticky z-10 bg-[#2a1520] px-2 py-2 text-[13px] font-semibold text-rose-300')} style={stickyAct}>Sunday</td>
                  <td colSpan={6} className={clsx(cellB, 'bg-[#2a1520] px-3 text-xs text-rose-300/80')}>Closed for site manpower unless opened as a work day</td>
                  {kinds.map((k) => <td key={k.d} className={clsx(cellB, 'text-center text-[11px] font-bold', k.kind === 'sunday' ? 'bg-rose-500/30 text-rose-100' : 'bg-[#2a1520]')}>{k.kind === 'sunday' ? 'SUNDAY' : ''}</td>)}
                </tr>
              )}
              {kinds.some((k) => k.kind === 'holiday') && (
                <tr>
                  <td className={clsx(cellB, 'sticky left-0 z-10 bg-[#2a1520] text-center text-rose-300')} style={stickySno}>-</td>
                  <td className={clsx(cellB, 'sticky z-10 bg-[#2a1520] px-2 py-2 text-[13px] font-semibold text-rose-300')} style={stickyAct}>Holiday</td>
                  <td colSpan={6} className={clsx(cellB, 'bg-[#2a1520] px-3 text-xs text-rose-300/80')}>Approved company holidays (Holiday Calendar tab)</td>
                  {kinds.map((k) => <td key={k.d} title={k.holidayName ?? undefined} className={clsx(cellB, 'max-w-[88px] truncate px-1 text-center text-[11px] font-bold', k.kind === 'holiday' ? 'bg-rose-500/30 text-rose-100' : 'bg-[#2a1520]')}>{k.holidayName ?? ''}</td>)}
                </tr>
              )}
            </>}
            {!views.length && <tr><td colSpan={8 + dates.length} className="px-3 py-6 text-center text-slate-500">No activity matches the filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="border-t border-dark-700 px-4 py-2 text-[11px] leading-relaxed text-slate-500">
        <Lock className="mr-1 inline h-3 w-3" />Synced from the Master Schedule. Type numbers straight into the cells; Enter or ↓ moves down, Tab moves right.
        Planned Manpower / Day = people planned per working day. Actual Manpower / Day = average of the daily entries. Manpower % = Actual / Day ÷ Planned / Day × 100.
        <span className="ml-2" style={{ color: BAND_HEX.green }}>■ 100% or above</span><span className="ml-2" style={{ color: BAND_HEX.orange }}>■ 75% to below 100%</span><span className="ml-2" style={{ color: BAND_HEX.red }}>■ below 75%</span>
        <span className="ml-2">Pink = Sunday or approved holiday (closed; + opens it as a work day). Dark &quot;-&quot; = outside that activity&apos;s actual dates.</span>
      </div>
    </Card>
  );
}

// ───────────────────────── Daily rows of one activity ─────────────────────────
function DayDetail({ view, canEdit, today, queue, onClose }: { view: ActivityView; canEdit: boolean; today: string; queue: (e: ManpowerEntry) => void; onClose: () => void }) {
  const a = view.activity;
  const th = 'sticky top-0 z-10 border-b border-dark-600 bg-[#0f1b33] px-2 py-2 text-left text-[11px] font-bold uppercase text-slate-200';
  const t = view.totals;
  return (
    <Modal open wide onClose={onClose} title={<span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-sky-300" />{a.sNo}. {a.activityName}</span>}>
      <div className="mb-3 grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
        <div className="rounded-lg bg-dark-900 px-3 py-2"><div className="text-[11px] text-slate-400">Actual dates (Master Schedule)</div><div className="font-mono text-white">{view.range ? `${dmy(view.range.start)} → ${dmy(view.range.end)}${view.range.open ? ' (open)' : ''}` : 'Not started'}</div></div>
        <div className="rounded-lg bg-dark-900 px-3 py-2"><div className="text-[11px] text-slate-400">Planned (man-days)</div><div className="font-mono text-sky-200">{t.planned}</div></div>
        <div className="rounded-lg bg-dark-900 px-3 py-2"><div className="text-[11px] text-slate-400">Actual (man-days)</div><div className="font-mono text-emerald-200">{t.actual}</div></div>
        <div className="rounded-lg bg-dark-900 px-3 py-2"><div className="text-[11px] text-slate-400">Manpower %</div><div className="mt-0.5"><PctBadge p={t.pct} /></div></div>
        <div className="rounded-lg bg-dark-900 px-3 py-2"><div className="text-[11px] text-slate-400">Site incharge (activity)</div><div className="truncate text-violet-200">{view.siteIncharge ?? '—'}</div></div>
      </div>
      {!view.days.length ? (
        <p className="text-sm text-slate-400">No days to show. Daily rows are generated from the actual start and end dates in the Master Schedule{view.range ? ', and the filters may be hiding them' : ''}.</p>
      ) : (
        <div className="max-h-[60vh] overflow-auto rounded-lg border border-dark-700">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead><tr>
              <th className={clsx(th, 'min-w-[104px]')}>Date</th><th className={clsx(th, 'min-w-[96px]')}>Day</th><th className={th}>Type</th>
              <th className={clsx(th, 'w-24 text-center')}>Planned Daily Manpower</th><th className={clsx(th, 'w-24 text-center')}>Actual Daily Manpower</th><th className={clsx(th, 'w-24 text-center')}>%</th>
              <th className={clsx(th, 'w-40')}>Site Incharge</th><th className={clsx(th, 'w-48')}>Remarks</th>
            </tr></thead>
            <tbody>
              {view.days.map((d) => <DayLine key={d.date} a={a.activityId} d={d} canEdit={canEdit} today={today} queue={queue} defaultIncharge={view.siteIncharge} />)}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-500">Sundays and approved holidays are shown in pink and closed for entry. An authorised user can mark one as a work day to record site work. Each day&apos;s numbers are entered separately and saved automatically; actual manpower cannot be entered for future dates.</p>
    </Modal>
  );
}

function DayLine({ a, d, canEdit, today, queue, defaultIncharge }: { a: string; d: DayRow; canEdit: boolean; today: string; queue: (e: ManpowerEntry) => void; defaultIncharge: string | null }) {
  const r = d.record;
  const off = d.kind !== 'work';
  const open = !off || !!r?.offDayWork;
  const editable = canEdit && open;
  const p = manpowerPct(d.planned, r?.actual);
  return (
    <tr className={clsx('border-b border-dark-800', off && 'bg-rose-500/10', d.outOfRange && 'outline outline-1 outline-amber-500/50')}>
      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[13px] text-white">{dmy(d.date)}</td>
      <td className={clsx('whitespace-nowrap px-2 py-1.5 text-[13px]', off ? 'font-semibold text-rose-300' : 'text-slate-300')}>{d.weekday}</td>
      <td className="px-2 py-1.5 text-xs">
        {d.kind === 'sunday' && <span className="font-bold tracking-wide text-rose-300">SUNDAY</span>}
        {d.kind === 'holiday' && <span className="font-semibold text-rose-300">HOLIDAY – {d.holidayName}</span>}
        {d.kind === 'work' && <span className="text-slate-400">Working day</span>}
        {off && !r?.offDayWork && (r?.planned != null || r?.actual != null) && <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200" title="Numbers were entered before this day was closed. Mark it as a work day to keep and edit them.">Entered before closure</span>}
        {d.outOfRange && <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-200" title="This date is no longer inside the activity's actual dates in the Master Schedule">Review</span>}
        {off && canEdit && (
          <button onClick={() => queue({ activityId: a, date: d.date, offDayWork: !r?.offDayWork })} disabled={!!r?.offDayWork && (r.planned != null || r.actual != null)}
            title={r?.offDayWork && (r.planned != null || r.actual != null) ? 'Clear the numbers first' : undefined}
            className="ml-2 rounded border border-rose-400/50 px-1.5 py-0.5 text-[11px] text-rose-200 hover:bg-rose-500/20 disabled:opacity-40">{r?.offDayWork ? 'Work day ✓ (undo)' : 'Mark as work day'}</button>
        )}
        {off && !canEdit && r?.offDayWork && <span className="ml-2 text-[11px] text-rose-200">Work recorded</span>}
      </td>
      <td className="px-2 py-1"><NumCell label={`Planned ${dmy(d.date)}`} disabled={!editable} value={r?.planned ?? null} placeholder={d.plannedFromActivity ? String(d.planned) : ''} onCommit={(v) => queue({ activityId: a, date: d.date, planned: v })} /></td>
      <td className="px-2 py-1"><NumCell label={`Actual ${dmy(d.date)}`} disabled={!editable || d.date > today} value={r?.actual ?? null} onCommit={(v) => queue({ activityId: a, date: d.date, actual: v })} /></td>
      <td className="px-2 py-1 text-center"><span className={PCT_CLS(p)}><PctBadge p={p} /></span></td>
      <td className="px-2 py-1"><TextCell label={`Site incharge ${dmy(d.date)}`} list="mp-incharges" disabled={!editable} value={r?.siteIncharge ?? null} placeholder={defaultIncharge ?? ''} onCommit={(v) => queue({ activityId: a, date: d.date, siteIncharge: v })} /></td>
      <td className="px-2 py-1"><TextCell label={`Remarks ${dmy(d.date)}`} disabled={!canEdit} value={r?.remarks ?? null} placeholder="Optional" onCommit={(v) => queue({ activityId: a, date: d.date, remarks: v })} /></td>
    </tr>
  );
}

// ───────────────────────── Daily Timeline (dates across) ─────────────────────────
function Timeline({ views, canEdit, today, from, to, holidays, queue, onOpen }: { views: ActivityView[]; canEdit: boolean; today: string; from: string; to: string; holidays: CompanyHoliday[]; queue: (e: ManpowerEntry) => void; onOpen: (id: string) => void }) {
  const [winFrom, setWinFrom] = useState(from || monthStart(today));
  const [winTo, setWinTo] = useState(to || monthEnd(today));
  useEffect(() => { if (from) setWinFrom(from); if (to) setWinTo(to); }, [from, to]);
  const hmap = useMemo(() => approvedHolidayMap(holidays), [holidays]);
  const dates = useMemo(() => { const out: string[] = []; for (let d = winFrom; d <= winTo && out.length < 93; d = addDays(d, 1)) out.push(d); return out; }, [winFrom, winTo]);
  const shift = (months: number) => { const [y, m] = winFrom.split('-').map(Number); const s = new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10); setWinFrom(s); setWinTo(monthEnd(s)); };
  const rows = views.filter((v) => v.days.length);
  const byDate = (v: ActivityView) => new Map(v.days.map((d) => [d.date, d]));
  const stickyL = 'sticky left-0 z-20 bg-[#0b111c]';
  return (
    <Card bodyClass="p-0" title="Daily Timeline" subtitle="Each activity has two lines: P = planned daily manpower, A = actual. Pink columns are Sundays and approved holidays."
      right={<div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => shift(-1)}>‹ Prev</Button>
        <Input type="date" value={winFrom} onChange={(e) => e.target.value && setWinFrom(e.target.value)} />
        <span className="text-slate-500">→</span>
        <Input type="date" value={winTo} onChange={(e) => e.target.value && setWinTo(e.target.value)} />
        <Button variant="ghost" size="sm" className="whitespace-nowrap" onClick={() => shift(1)}>Next ›</Button>
      </div>}>
      {dates.length >= 93 && <div className="px-4 py-2 text-xs text-amber-300">Showing the first 93 days of the range. Narrow the dates to see the rest.</div>}
      {!rows.length ? <div className="p-6 text-sm text-slate-400">No activity has days in this range. Activities need actual start dates in the Master Schedule.</div> : (
        <div className="max-h-[66vh] overflow-auto">
          <table className="border-collapse text-xs">
            <thead>
              <tr>
                <th className={clsx(stickyL, 'top-0 z-30 min-w-[260px] border-b border-r border-dark-600 bg-[#0f1b33] px-3 py-2 text-left text-[11px] uppercase text-slate-200')}>Activity</th>
                <th className="sticky top-0 z-10 w-8 border-b border-r border-dark-600 bg-[#0f1b33]" />
                {dates.map((d) => {
                  const k = dayKind(d, hmap);
                  return (
                    <th key={d} title={k.holidayName ?? (k.kind === 'sunday' ? 'SUNDAY' : weekdayOf(d))} className={clsx('sticky top-0 z-10 min-w-[84px] whitespace-nowrap border-b border-r border-dark-700 px-2 py-2 text-center text-[12px] font-bold', k.kind === 'work' ? 'bg-[#0f1b33] text-white' : 'bg-rose-700 text-white', d === today && 'ring-2 ring-inset ring-emerald-400')}>
                      {k.kind === 'sunday' ? 'SUN' : k.kind === 'holiday' ? 'HOL' : weekdayOf(d).slice(0, 3)} <span className="font-mono">{d.slice(8, 10)}-{d.slice(5, 7)}</span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const m = byDate(v);
                return (
                  <Fragment key={v.activity.activityId}>
                    {(['planned', 'actual'] as const).map((f, i) => (
                      <tr key={f} className={clsx(i === 1 && 'border-b-2 border-dark-600')}>
                        {i === 0 && <td rowSpan={2} className={clsx(stickyL, 'border-b-2 border-r border-dark-600 px-3 py-1 align-top')}>
                          <button onClick={() => onOpen(v.activity.activityId)} className="text-left text-[12px] font-semibold text-white hover:text-sky-300 hover:underline"><span className="mr-1 font-mono text-slate-500">{v.activity.sNo}.</span>{v.activity.activityName}</button>
                          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-500">{v.siteIncharge && <span className="inline-flex items-center gap-1 text-violet-300"><UserRound className="h-3 w-3" />{v.siteIncharge}</span>}<PctBadge p={activityPct(v)} /></div>
                        </td>}
                        <td className={clsx('border-r border-dark-700 text-center font-bold', f === 'planned' ? 'text-sky-300' : 'text-emerald-300')}>{f === 'planned' ? 'P' : 'A'}</td>
                        {dates.map((d) => {
                          const day = m.get(d);
                          if (!day) return <td key={d} className="border-r border-dark-800 bg-dark-950/60 text-center text-slate-700">·</td>;
                          const off = day.kind !== 'work';
                          const open = !off || !!day.record?.offDayWork;
                          if (off && !open && day.record?.[f] != null) return (
                            <td key={d} title={`${day.kind === 'sunday' ? 'SUNDAY' : day.holidayName}: recorded before this day was closed. Open the activity and mark it as a work day to change it.`} className="border-r border-dark-800 bg-rose-500/15 text-center font-mono text-[11px] text-rose-200/80">{day.record[f]}</td>
                          );
                          if (off && !open) return (
                            <td key={d} className="border-r border-dark-800 bg-rose-500/15 text-center">
                              {i === 0 && canEdit ? <button title={`${day.kind === 'sunday' ? 'SUNDAY' : day.holidayName}: mark as work day`} onClick={() => queue({ activityId: v.activity.activityId, date: d, offDayWork: true })} className="h-6 w-full text-rose-300 hover:bg-rose-500/25"><Plus className="mx-auto h-3 w-3" /></button> : <span className="text-[9px] text-rose-300/70">{i === 0 ? (day.kind === 'sunday' ? 'SUN' : 'HOL') : ''}</span>}
                            </td>
                          );
                          return (
                            <td key={d} className={clsx('border-r border-dark-800 p-0.5', off && 'bg-rose-500/15', day.outOfRange && 'bg-amber-500/10')}>
                              <NumCell label={`${f} ${v.activity.activityName} ${dmy(d)}`} className="min-w-[60px] px-0" disabled={!canEdit || (f === 'actual' && d > today)} value={day.record?.[f] ?? null} placeholder={f === 'planned' && day.plannedFromActivity ? String(day.planned) : undefined} onCommit={(val) => queue({ activityId: v.activity.activityId, date: d, [f]: val })} />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ───────────────────────── Reports ─────────────────────────
function Reports({ views }: { views: ActivityView[] }) {
  const [kind, setKind] = useState<'day' | 'activity' | 'week' | 'month'>('week');
  const records = useMemo(() => views.flatMap((v) => dayRecords(v.days, v.activity.activityId)), [views]);
  const rows = useMemo(() => kind === 'activity'
    ? views.map((v) => ({ key: v.activity.activityId, label: `${v.activity.sNo}. ${v.activity.activityName}`, ...v.totals, pct: activityPct(v) }))
    : periodReport(records, kind).map((p) => ({ ...p })), [kind, views, records]);
  const total = totalsOf(records);
  const chart = rows.filter((r) => r.planned || r.actual).map((r) => ({ name: r.label.length > 26 ? `${r.label.slice(0, 24)}…` : r.label, Planned: r.planned, Actual: r.actual, pct: r.pct == null ? null : Math.round(r.pct * 10) / 10 }));
  const th = 'sticky top-0 z-10 border-b border-dark-600 bg-[#0f1b33] px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-200';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 rounded-lg border border-dark-700 bg-dark-900 p-1 text-sm">
        {([['day', 'Daily manpower report'], ['activity', 'Activity-wise'], ['week', 'Weekly'], ['month', 'Monthly']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setKind(k)} className={clsx('rounded-md px-3 py-1.5 font-semibold', kind === k ? 'bg-brand-blue text-white' : 'text-slate-400 hover:text-white')}>{l}</button>
        ))}
      </div>
      <Card title="Planned vs Actual Manpower" subtitle="Bars: man-days. Line: manpower % (right axis).">
        {!chart.length ? <p className="text-sm text-slate-400">No manpower recorded yet for the selected filters.</p> : (
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={chart} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1e283b" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} interval="preserveStartEnd" minTickGap={20} />
              <YAxis yAxisId="l" stroke="#64748b" fontSize={11} tickLine={false} />
              <YAxis yAxisId="r" orientation="right" stroke="#64748b" fontSize={11} tickLine={false} unit="%" domain={[0, (max: number) => Math.max(120, Math.ceil(max / 10) * 10)]} />
              <Tooltip {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="l" dataKey="Planned" fill="#3b82f6" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar yAxisId="l" dataKey="Actual" fill="#10b981" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Line yAxisId="r" dataKey="pct" name="Manpower %" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </Card>
      <Card bodyClass="p-0">
        <div className="max-h-[55vh] overflow-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr>
              <th className={th}>{kind === 'day' ? 'Date' : kind === 'week' ? 'Week (Mon–Sun)' : kind === 'month' ? 'Month' : 'Activity'}</th>
              <th className={clsx(th, 'text-right')}>Planned (man-days)</th><th className={clsx(th, 'text-right')}>Actual (man-days)</th><th className={clsx(th, 'text-center')}>Manpower %</th><th className={clsx(th, 'text-right')}>Days reported</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-dark-800">
                  <td className="px-3 py-1.5 text-white">{r.label}</td>
                  <td className="px-3 py-1.5 text-right font-mono text-sky-200">{r.planned}</td>
                  <td className="px-3 py-1.5 text-right font-mono text-emerald-200">{r.actual}</td>
                  <td className="px-3 py-1.5 text-center"><PctBadge p={r.pct} /></td>
                  <td className="px-3 py-1.5 text-right font-mono text-slate-400">{r.daysReported}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No manpower recorded yet.</td></tr>}
            </tbody>
            {rows.length > 0 && <tfoot><tr className="bg-dark-900 font-bold">
              <td className="px-3 py-2 text-white">Total</td><td className="px-3 py-2 text-right font-mono text-sky-200">{total.planned}</td><td className="px-3 py-2 text-right font-mono text-emerald-200">{total.actual}</td>
              <td className="px-3 py-2 text-center"><PctBadge p={total.pct} /></td><td className="px-3 py-2 text-right font-mono text-slate-400">{total.daysReported}</td>
            </tr></tfoot>}
          </table>
        </div>
      </Card>
    </div>
  );
}

// ───────────────────────── Holiday calendar & site incharges ─────────────────────────
function HolidaysAndIncharges({ data, reload }: { data: ManpowerData; reload: () => Promise<void> }) {
  const { toast, project } = useApp();
  const [year, setYear] = useState(Number(data.today.slice(0, 4)));
  const [nd, setNd] = useState({ date: '', name: '', reference: '' });
  const [busy, setBusy] = useState('');
  const [inc, setInc] = useState({ name: '', phone: '' });
  const list = data.holidays.filter((h) => h.date.startsWith(String(year)));
  const years = [...new Set([...data.holidays.map((h) => Number(h.date.slice(0, 4))), ...TN_YEARS, Number(data.today.slice(0, 4))])].sort();
  const run = async (key: string, f: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try { await f(); toast(msg); await reload(); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(''); }
  };
  const pendingN = list.filter((h) => h.status === 'pending').length;
  const th = 'sticky top-0 border-b border-dark-600 bg-[#0f1b33] px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-200';
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2" title="Company Holiday Calendar (Manpower)" subtitle="Only APPROVED holidays close days for site manpower. Public holidays are loaded as pending: a public holiday is not automatically a company holiday."
        right={<Select value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>}>
        {data.isAdmin && (
          <div className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-dark-700 bg-dark-900 p-3">
            <Field label="Date"><Input type="date" value={nd.date} onChange={(e) => setNd({ ...nd, date: e.target.value })} /></Field>
            <Field label="Holiday name"><Input className="w-56" value={nd.name} onChange={(e) => setNd({ ...nd, name: e.target.value })} placeholder="e.g. Company foundation day" /></Field>
            <Field label="Reference (optional)"><Input className="w-48" value={nd.reference} onChange={(e) => setNd({ ...nd, reference: e.target.value })} placeholder="Circular no." /></Field>
            <Button size="sm" loading={busy === 'add'} disabled={!nd.date || !nd.name.trim()} onClick={() => void run('add', () => api.addCompanyHoliday({ ...nd, approve: true }), 'Company holiday added and approved').then(() => setNd({ date: '', name: '', reference: '' }))}><Plus className="h-4 w-4" />Add company holiday</Button>
            {TN_YEARS.includes(year) && <Button size="sm" variant="outline" loading={busy === 'tn'} onClick={() => void run('tn', () => api.loadTnHolidays(year), `Tamil Nadu ${year} holidays checked`)}>Load Tamil Nadu {year} list</Button>}
            {pendingN > 0 && <span className="text-xs text-amber-300">{pendingN} pending: check each date against the Government Order, then approve or reject.</span>}
          </div>
        )}
        <div className="max-h-[56vh] overflow-auto rounded-lg border border-dark-700">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead><tr><th className={th}>Date</th><th className={th}>Day</th><th className={th}>Holiday</th><th className={th}>Source / reference</th><th className={th}>Status</th>{data.isAdmin && <th className={th}>Action</th>}</tr></thead>
            <tbody>
              {list.map((h) => (
                <tr key={h.date} className={clsx('border-b border-dark-800', h.status === 'approved' && 'bg-rose-500/10')}>
                  <td className="whitespace-nowrap px-3 py-1.5 font-mono text-white">{dmy(h.date)}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-slate-300">{weekdayOf(h.date)}</td>
                  <td className="px-3 py-1.5 text-white">{h.name}</td>
                  <td className="min-w-[220px] px-3 py-1.5 text-xs text-slate-400">{h.source}{h.reference ? <div className="text-slate-500">{h.reference}</div> : null}</td>
                  <td className="px-3 py-1.5">
                    <span className={clsx('rounded px-2 py-0.5 text-xs font-semibold', h.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' : h.status === 'rejected' ? 'bg-slate-500/20 text-slate-400' : 'bg-amber-500/20 text-amber-300')}>{h.status}</span>
                    {h.approvedBy && h.status === 'approved' && <div className="mt-0.5 text-[10px] text-slate-500">by {h.approvedBy}</div>}
                  </td>
                  {data.isAdmin && <td className="px-3 py-1.5">
                    <div className="flex gap-1">
                      {h.status !== 'approved' && <button title="Approve" onClick={() => void run(`a${h.date}`, () => api.updateCompanyHoliday({ date: h.date, status: 'approved' }), `${h.name} approved`)} className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-emerald-500/50 px-2 py-0.5 text-xs text-emerald-300 hover:bg-emerald-500/15"><ShieldCheck className="h-3.5 w-3.5" />Approve</button>}
                      {h.status !== 'rejected' && <button title="Reject" onClick={() => void run(`r${h.date}`, () => api.updateCompanyHoliday({ date: h.date, status: 'rejected' }), `${h.name} rejected`)} className="rounded border border-dark-500 px-2 py-0.5 text-xs text-slate-300 hover:bg-dark-700">Reject</button>}
                      <button title="Rename" onClick={() => { const n = prompt('Holiday name', h.name); if (n && n.trim() && n.trim() !== h.name) void run(`e${h.date}`, () => api.updateCompanyHoliday({ date: h.date, name: n.trim() }), 'Holiday renamed'); }} className="rounded border border-dark-500 px-2 py-0.5 text-xs text-slate-300 hover:bg-dark-700">Edit</button>
                      <button title="Remove" onClick={() => { if (confirm(`Remove ${h.name} (${dmy(h.date)}) from the company calendar?`)) void run(`d${h.date}`, () => api.deleteCompanyHoliday(h.date), 'Holiday removed'); }} className="rounded border border-rose-500/40 px-1.5 py-0.5 text-rose-300 hover:bg-rose-500/15"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>}
                </tr>
              ))}
              {!list.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">No holidays for {year}.{TN_YEARS.includes(year) ? '' : ' Add them from the Government Order.'}</td></tr>}
            </tbody>
          </table>
        </div>
        {!data.isAdmin && <p className="mt-2 text-xs text-slate-500">Only administrators can add, edit or approve holidays.</p>}
      </Card>

      <Card title="Site Incharges" subtitle={`For ${project?.name ?? 'this project'}. Assign them on the Activity Summary or per day.`}>
        {data.canEdit && (
          <div className="mb-3 space-y-2">
            <Input className="w-full" placeholder="Name" value={inc.name} onChange={(e) => setInc({ ...inc, name: e.target.value })} />
            <Input className="w-full" placeholder="Phone (optional)" value={inc.phone} onChange={(e) => setInc({ ...inc, phone: e.target.value })} />
            <Button size="sm" disabled={!inc.name.trim()} loading={busy === 'inc'} onClick={() => void run('inc', () => api.addSiteIncharge(data.project.id, inc.name.trim(), inc.phone.trim() || undefined), 'Site incharge added').then(() => setInc({ name: '', phone: '' }))}><Plus className="h-4 w-4" />Add site incharge</Button>
          </div>
        )}
        <ul className="divide-y divide-dark-800">
          {data.incharges.filter((i) => i.active).map((i) => (
            <li key={i.name} className="flex items-center justify-between py-2 text-sm">
              <span className="flex items-center gap-2 text-white"><UserRound className="h-4 w-4 text-violet-300" />{i.name}{i.phone && <span className="font-mono text-xs text-slate-500">{i.phone}</span>}</span>
              {data.canEdit && <button onClick={() => { if (confirm(`Remove ${i.name} from the list? Past records keep the name.`)) void run(`x${i.name}`, () => api.removeSiteIncharge(data.project.id, i.name), 'Removed from the list'); }} className="text-slate-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}
          {!data.incharges.some((i) => i.active) && <li className="py-3 text-sm text-slate-500">No site incharges added yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
