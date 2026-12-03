import { audit, handler, ok, requireUser } from '@/server/auth';
import { getStore } from '@/server/store';
import { listBackups, makeBackup, KEEP } from '@/server/backup';

/** Backup & Restore is for the full-rights account (Admin with edit rights). */
const backupUser = () => requireUser({ admin: true, edit: true });

export const GET = handler(async () => {
  await backupUser();
  return ok({ backups: await listBackups(), keep: KEEP });
});

/** Backup now. */
export const POST = handler(async () => {
  const u = await backupUser();
  const meta = await makeBackup('manual', u.email);
  await getStore().addAudit([audit(u, { action: 'BACKUP_CREATED', projectId: 'GLOBAL', newValue: `${meta.id} (${meta.summary.projects.length} projects, ${meta.summary.activities} activities)` })]);
  return ok({ backup: meta }, 201);
});
