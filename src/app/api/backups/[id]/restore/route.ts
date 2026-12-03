import { audit, body, handler, ok, requireUser } from '@/server/auth';
import { getStore, HttpError } from '@/server/store';
import { restoreProject } from '@/server/backup';

/** Restore one project from a backup (a "Before restore" backup is made first). */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const u = await requireUser({ admin: true, edit: true });
  const { id } = await ctx.params;
  const b = await body<{ projectId?: string; confirm?: boolean }>(req);
  if (!b.projectId) throw new HttpError(400, 'Choose the project to restore');
  if (b.confirm !== true) throw new HttpError(400, 'Please confirm the restore');
  const r = await restoreProject(id, b.projectId, u.email);
  await getStore().addAudit([audit(u, { action: 'PROJECT_RESTORED', projectId: b.projectId, projectName: r.project.name, newValue: `from backup ${id} (${r.activities} activities); safety backup ${r.safety.id}` })]);
  return ok({ restored: { projectId: b.projectId, name: r.project.name, activities: r.activities }, safety: r.safety });
});
