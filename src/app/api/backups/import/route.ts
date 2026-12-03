import { audit, body, handler, ok, requireUser } from '@/server/auth';
import { getStore } from '@/server/store';
import { importBackup } from '@/server/backup';

/** Upload a downloaded backup file; it is checked and added to the backup list, ready to restore from. */
export const POST = handler(async (req: Request) => {
  const u = await requireUser({ admin: true, edit: true });
  const meta = await importBackup(await body<unknown>(req), u.email);
  await getStore().addAudit([audit(u, { action: 'BACKUP_UPLOADED', projectId: 'GLOBAL', newValue: `${meta.id} (${meta.summary.projects.length} projects)` })]);
  return ok({ backup: meta }, 201);
});
