// Site incharges of a project (the names offered when assigning activities and days).
import { audit, body, handler, ok, requireUser } from '@/server/auth';
import { assertProjectAccess } from '@/server/projectLock';
import { getStore, HttpError } from '@/server/store';
import { manpowerStore } from '@/server/manpowerStore';

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (req: Request, ctx: Ctx) => {
  const u = await requireUser({ edit: true, module: 'manpower' });
  const { id } = await ctx.params;
  await assertProjectAccess(u, id);
  const b = await body<{ name?: string; phone?: string }>(req);
  const name = String(b.name ?? '').trim().slice(0, 80);
  if (!name) throw new HttpError(400, 'Name is required');
  const phone = b.phone ? String(b.phone).replace(/[^\d+ -]/g, '').slice(0, 20) || null : null;
  await manpowerStore().upsertIncharge(id, { name, phone, active: true }, u.email);
  await getStore().addAudit([audit(u, { action: 'SITE_INCHARGE_ADDED', projectId: id, newValue: name })]);
  return ok({ ok: true }, 201);
});

/** Removes a name from the list (past records keep it). */
export const DELETE = handler(async (req: Request, ctx: Ctx) => {
  const u = await requireUser({ edit: true, module: 'manpower' });
  const { id } = await ctx.params;
  await assertProjectAccess(u, id);
  const name = new URL(req.url).searchParams.get('name')?.trim();
  if (!name) throw new HttpError(400, 'name is required');
  await manpowerStore().removeIncharge(id, name);
  await getStore().addAudit([audit(u, { action: 'SITE_INCHARGE_REMOVED', projectId: id, oldValue: name })]);
  return ok({ ok: true });
});
