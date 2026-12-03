import { NextResponse } from 'next/server';
import { handler, requireUser } from '@/server/auth';
import { getBackup } from '@/server/backup';

/** Download one backup as a .json file. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireUser({ admin: true, edit: true });
  const { id } = await ctx.params;
  const { meta, data } = await getBackup(id);
  const ist = new Date(Date.parse(meta.createdAt) + 330 * 60_000).toISOString(); // file name in India time
  const name = `SWELECT_Backup_${ist.slice(0, 16).split(/\D+/).join('-')}_IST.json`;
  return new NextResponse(JSON.stringify(data, null, 1), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
});
