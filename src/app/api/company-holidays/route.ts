// Company holiday calendar for Manpower Management.
// Public holidays are loaded as 'pending'; only approved holidays apply to the daily manpower rows.
// Administrators add, edit, approve, reject or remove holidays. The schedule's working calendar is separate.
import { audit, body, handler, ok, requireUser } from '@/server/auth';
import { getStore, HttpError } from '@/server/store';
import { manpowerStore } from '@/server/manpowerStore';
import { isValidIso } from '@/lib/calendar';
import { TN_PUBLIC_HOLIDAYS } from '@/lib/tnHolidays';
import type { CompanyHoliday, HolidayStatus } from '@/lib/manpower';

const STATUSES: HolidayStatus[] = ['pending', 'approved', 'rejected'];

export const GET = handler(async () => {
  await requireUser({ module: 'manpower' });
  return ok({ holidays: await manpowerStore().listHolidays() });
});

/** POST { date, name, reference?, approve? } adds a company holiday. POST { action: 'load-tn', year } loads that year's TN list as pending. */
export const POST = handler(async (req: Request) => {
  const u = await requireUser({ admin: true });
  const b = await body<{ date?: string; name?: string; reference?: string; approve?: boolean; action?: string; year?: number }>(req);
  const mp = manpowerStore();
  const existing = new Map((await mp.listHolidays()).map((h) => [h.date, h]));
  if (b.action === 'load-tn') {
    const list = TN_PUBLIC_HOLIDAYS.filter((h) => h.date.startsWith(String(b.year)));
    if (!list.length) throw new HttpError(404, `No Tamil Nadu list for ${b.year} is included. Add its holidays from the Government Order.`);
    let added = 0;
    for (const h of list) if (!existing.has(h.date)) { await mp.upsertHoliday({ ...h, status: 'pending', createdBy: u.email, updatedBy: u.email }); added++; }
    await getStore().addAudit([audit(u, { action: 'HOLIDAYS_LOADED', projectId: 'GLOBAL', newValue: `Tamil Nadu ${b.year}: ${added} added as pending` })]);
    return ok({ added });
  }
  if (!isValidIso(b.date)) throw new HttpError(400, 'Date must be YYYY-MM-DD');
  const name = String(b.name ?? '').trim().slice(0, 120);
  if (!name) throw new HttpError(400, 'Holiday name is required');
  if (existing.has(b.date)) throw new HttpError(409, `${b.date} already has a holiday (${existing.get(b.date)!.name}). Edit it instead.`);
  const now = new Date().toISOString();
  const h: CompanyHoliday = { date: b.date, name, source: 'Company', reference: b.reference ? String(b.reference).slice(0, 160) : null, status: b.approve ? 'approved' : 'pending', createdBy: u.email, updatedBy: u.email, approvedBy: b.approve ? u.email : null, approvedAt: b.approve ? now : null };
  await mp.upsertHoliday(h);
  await getStore().addAudit([audit(u, { action: 'COMPANY_HOLIDAY_ADDED', projectId: 'GLOBAL', newValue: `${h.date} ${h.name} (${h.status})` })]);
  return ok({ holiday: h }, 201);
});

/** PATCH { date, name?, reference?, status? } edits or approves / rejects a holiday. */
export const PATCH = handler(async (req: Request) => {
  const u = await requireUser({ admin: true });
  const b = await body<{ date?: string; name?: string; reference?: string; status?: string }>(req);
  const mp = manpowerStore();
  const h = (await mp.listHolidays()).find((x) => x.date === b.date);
  if (!h) throw new HttpError(404, 'Holiday not found');
  const next: CompanyHoliday = { ...h, updatedBy: u.email };
  if (b.name != null) { const n = String(b.name).trim().slice(0, 120); if (!n) throw new HttpError(400, 'Holiday name is required'); next.name = n; }
  if (b.reference !== undefined) next.reference = b.reference ? String(b.reference).slice(0, 160) : null;
  if (b.status != null) {
    if (!STATUSES.includes(b.status as HolidayStatus)) throw new HttpError(400, 'Status must be pending, approved or rejected');
    next.status = b.status as HolidayStatus;
    next.approvedBy = next.status === 'approved' ? u.email : null;
    next.approvedAt = next.status === 'approved' ? new Date().toISOString() : null;
  }
  await mp.upsertHoliday(next);
  await getStore().addAudit([audit(u, { action: 'COMPANY_HOLIDAY_UPDATED', projectId: 'GLOBAL', oldValue: `${h.date} ${h.name} (${h.status})`, newValue: `${next.date} ${next.name} (${next.status})` })]);
  return ok({ holiday: next });
});

export const DELETE = handler(async (req: Request) => {
  const u = await requireUser({ admin: true });
  const date = new URL(req.url).searchParams.get('date');
  if (!isValidIso(date)) throw new HttpError(400, 'date query parameter required');
  await manpowerStore().deleteHoliday(date);
  await getStore().addAudit([audit(u, { action: 'COMPANY_HOLIDAY_REMOVED', projectId: 'GLOBAL', oldValue: date })]);
  return ok({ ok: true });
});
