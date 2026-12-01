// Site incharge assigned to a Civil & Site Execution activity.
import { audit, body, handler, ok, requireUser } from '@/server/auth';
import { assertProjectAccess } from '@/server/projectLock';
import { getStore, HttpError } from '@/server/store';
import { manpowerStore } from '@/server/manpowerStore';
import { manpowerActivities } from '@/lib/manpower';

type Ctx = { params: Promise<{ id: string }> };

export const PUT = handler(async (req: Request, ctx: Ctx) => {
  const u = await requireUser({ edit: true, module: 'manpower' });
  const { id } = await ctx.params;
  await assertProjectAccess(u, id);
  const store = getStore();
  const project = await store.getProject(id);
  if (!project) throw new HttpError(404, 'Project not found');
  const b = await body<{ activityId?: string; siteIncharge?: string | null }>(req);
  const a = manpowerActivities(await store.listActivities(id)).find((x) => x.activityId === String(b.activityId ?? '').toUpperCase());
  if (!a) throw new HttpError(400, 'Not a Civil & Site Execution activity of this project');
  const siteIncharge = b.siteIncharge == null ? null : String(b.siteIncharge).trim().slice(0, 80) || null;
  await manpowerStore().upsertSetting(id, { activityId: a.activityId, siteIncharge, activityName: a.activityName, sNo: a.sNo }, u.email);
  await store.addAudit([audit(u, { action: 'MANPOWER_INCHARGE_SET', projectId: id, projectName: project.name, activityId: a.activityId, activityName: a.activityName, fieldName: 'siteIncharge', newValue: siteIncharge })]);
  return ok({ ok: true });
});
