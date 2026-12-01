// Storage for Manpower Management: the Supabase tables (swelect_manpower_activity, swelect_manpower_daily,
// swelect_site_incharges, swelect_company_holidays) or, in local demo / tests, memory.
// Only the server reaches these tables (RLS blocks the browser keys); every route checks access first.
import type { CompanyHoliday, MPActivitySetting, MPDaily, SiteIncharge } from '@/lib/manpower';
import { getDb, HttpError } from './store';
import { TN_PUBLIC_HOLIDAYS } from '@/lib/tnHolidays';

export interface ManpowerStore {
  listDaily(projectId: string): Promise<MPDaily[]>;
  upsertDaily(projectId: string, rows: MPDaily[]): Promise<void>;
  listSettings(projectId: string): Promise<MPActivitySetting[]>;
  upsertSetting(projectId: string, s: MPActivitySetting, by: string): Promise<void>;
  listIncharges(projectId: string): Promise<SiteIncharge[]>;
  upsertIncharge(projectId: string, i: SiteIncharge, by: string): Promise<void>;
  removeIncharge(projectId: string, name: string): Promise<void>;
  listHolidays(): Promise<CompanyHoliday[]>;
  upsertHoliday(h: CompanyHoliday): Promise<void>;
  deleteHoliday(date: string): Promise<void>;
  deleteProject(projectId: string): Promise<void>;
}

const nn = <T>(v: T | undefined | null) => (v === undefined ? null : v);

// ───────── Supabase ─────────
type Db = NonNullable<ReturnType<typeof getDb>>;
class DbManpower implements ManpowerStore {
  constructor(private db: Db) {}
  private ok<T>(r: { data: T; error: { message: string } | null }): T {
    if (r.error) throw new HttpError(500, `Database error: ${r.error.message}`);
    return r.data;
  }
  async listDaily(projectId: string) {
    const rows: Record<string, unknown>[] = [];
    // page through (a large project can have many thousand daily rows)
    for (let from = 0; ; from += 1000) {
      const page = this.ok(await this.db.from('swelect_manpower_daily').select('*').eq('project_id', projectId).order('work_date').range(from, from + 999)) as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < 1000) break;
    }
    return rows.map((r) => ({
      activityId: String(r.activity_id), date: String(r.work_date).slice(0, 10), planned: r.planned == null ? null : Number(r.planned), actual: r.actual == null ? null : Number(r.actual),
      siteIncharge: (r.site_incharge as string) ?? null, remarks: (r.remarks as string) ?? null, offDayWork: !!r.off_day_work, activityName: (r.activity_name as string) ?? null,
      createdBy: (r.created_by as string) ?? null, createdAt: (r.created_at as string) ?? null, updatedBy: (r.updated_by as string) ?? null, updatedAt: (r.updated_at as string) ?? null,
    }));
  }
  async upsertDaily(projectId: string, rows: MPDaily[]) {
    if (!rows.length) return;
    this.ok(await this.db.from('swelect_manpower_daily').upsert(rows.map((r) => ({
      project_id: projectId, activity_id: r.activityId, work_date: r.date, planned: r.planned, actual: r.actual, site_incharge: r.siteIncharge, remarks: r.remarks,
      off_day_work: r.offDayWork, activity_name: nn(r.activityName), created_by: nn(r.createdBy), created_at: r.createdAt ?? new Date().toISOString(), updated_by: nn(r.updatedBy), updated_at: new Date().toISOString(),
    })), { onConflict: 'project_id,activity_id,work_date' }));
  }
  async listSettings(projectId: string) {
    const rows = this.ok(await this.db.from('swelect_manpower_activity').select('*').eq('project_id', projectId)) as Record<string, unknown>[];
    return rows.map((r) => ({ activityId: String(r.activity_id), siteIncharge: (r.site_incharge as string) ?? null, plannedManpower: r.planned_manpower == null ? null : Number(r.planned_manpower), activityName: (r.activity_name as string) ?? null, sNo: r.s_no == null ? null : Number(r.s_no), updatedBy: (r.updated_by as string) ?? null, updatedAt: (r.updated_at as string) ?? null }));
  }
  async upsertSetting(projectId: string, s: MPActivitySetting, by: string) {
    this.ok(await this.db.from('swelect_manpower_activity').upsert({ project_id: projectId, activity_id: s.activityId, site_incharge: s.siteIncharge, planned_manpower: s.plannedManpower ?? null, activity_name: nn(s.activityName), s_no: nn(s.sNo), updated_by: by, updated_at: new Date().toISOString() }, { onConflict: 'project_id,activity_id' }));
  }
  async listIncharges(projectId: string) {
    const rows = this.ok(await this.db.from('swelect_site_incharges').select('*').eq('project_id', projectId).order('name')) as Record<string, unknown>[];
    return rows.map((r) => ({ name: String(r.name), phone: (r.phone as string) ?? null, active: r.active !== false }));
  }
  async upsertIncharge(projectId: string, i: SiteIncharge, by: string) {
    this.ok(await this.db.from('swelect_site_incharges').upsert({ project_id: projectId, name: i.name, phone: i.phone, active: i.active, created_by: by }, { onConflict: 'project_id,name' }));
  }
  async removeIncharge(projectId: string, name: string) {
    this.ok(await this.db.from('swelect_site_incharges').update({ active: false }).eq('project_id', projectId).eq('name', name));
  }
  async listHolidays() {
    const rows = this.ok(await this.db.from('swelect_company_holidays').select('*').order('date')) as Record<string, unknown>[];
    return rows.map((r) => ({
      date: String(r.date).slice(0, 10), name: String(r.name), source: String(r.source), reference: (r.reference as string) ?? null, status: r.status as CompanyHoliday['status'],
      createdBy: (r.created_by as string) ?? null, approvedBy: (r.approved_by as string) ?? null, approvedAt: (r.approved_at as string) ?? null, updatedBy: (r.updated_by as string) ?? null, updatedAt: (r.updated_at as string) ?? null,
    }));
  }
  async upsertHoliday(h: CompanyHoliday) {
    this.ok(await this.db.from('swelect_company_holidays').upsert({
      date: h.date, name: h.name, source: h.source, reference: h.reference, status: h.status, created_by: nn(h.createdBy), approved_by: nn(h.approvedBy), approved_at: nn(h.approvedAt), updated_by: nn(h.updatedBy), updated_at: new Date().toISOString(),
    }, { onConflict: 'date' }));
  }
  async deleteHoliday(date: string) {
    this.ok(await this.db.from('swelect_company_holidays').delete().eq('date', date));
  }
  async deleteProject(projectId: string) {
    // Manpower history is kept even when a project is deleted (it can be restored with the project id).
    void projectId;
  }
}

// ───────── Memory (demo / tests) ─────────
interface Mem { daily: Map<string, MPDaily>; settings: Map<string, MPActivitySetting>; incharges: Map<string, SiteIncharge & { projectId: string }>; holidays: Map<string, CompanyHoliday> }
const g = globalThis as unknown as { __swManpower?: Mem };
class MemManpower implements ManpowerStore {
  private m: Mem;
  constructor() {
    this.m = g.__swManpower ??= {
      daily: new Map(), settings: new Map(), incharges: new Map(),
      holidays: new Map(TN_PUBLIC_HOLIDAYS.map((h) => [h.date, { ...h, status: 'pending' as const, createdBy: 'system' }])),
    };
  }
  async listDaily(projectId: string) {
    return [...this.m.daily.entries()].filter(([k]) => k.startsWith(`${projectId}|`)).map(([, v]) => ({ ...v })).sort((a, b) => a.date.localeCompare(b.date));
  }
  async upsertDaily(projectId: string, rows: MPDaily[]) {
    for (const r of rows) this.m.daily.set(`${projectId}|${r.activityId}|${r.date}`, { ...r, updatedAt: new Date().toISOString(), createdAt: r.createdAt ?? new Date().toISOString() });
  }
  async listSettings(projectId: string) {
    return [...this.m.settings.entries()].filter(([k]) => k.startsWith(`${projectId}|`)).map(([, v]) => ({ ...v }));
  }
  async upsertSetting(projectId: string, s: MPActivitySetting, by: string) {
    this.m.settings.set(`${projectId}|${s.activityId}`, { ...s, updatedBy: by, updatedAt: new Date().toISOString() });
  }
  async listIncharges(projectId: string) {
    return [...this.m.incharges.values()].filter((i) => i.projectId === projectId).map(({ projectId: _p, ...i }) => i).sort((a, b) => a.name.localeCompare(b.name));
  }
  async upsertIncharge(projectId: string, i: SiteIncharge) {
    this.m.incharges.set(`${projectId}|${i.name.toLowerCase()}`, { ...i, projectId });
  }
  async removeIncharge(projectId: string, name: string) {
    const k = `${projectId}|${name.toLowerCase()}`;
    const i = this.m.incharges.get(k);
    if (i) this.m.incharges.set(k, { ...i, active: false });
  }
  async listHolidays() {
    return [...this.m.holidays.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  async upsertHoliday(h: CompanyHoliday) {
    this.m.holidays.set(h.date, { ...h, updatedAt: new Date().toISOString() });
  }
  async deleteHoliday(date: string) {
    this.m.holidays.delete(date);
  }
  async deleteProject() {}
}

export function manpowerStore(): ManpowerStore {
  const db = getDb();
  return db ? new DbManpower(db) : new MemManpower();
}
