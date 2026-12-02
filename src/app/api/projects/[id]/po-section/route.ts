// PUT { enabled: boolean } -> switch the optional PO section on (as section 1, S.No renumbered) or off.
import { body, handler, ok, requireUser } from '@/server/auth';
import { setPoSection } from '@/server/projectService';
import { assertProjectAccess, lockState } from '@/server/projectLock';
import { HttpError } from '@/server/store';

type Ctx = { params: Promise<{ id: string }> };

export const PUT = handler(async (req: Request, ctx: Ctx) => {
  const u = await requireUser({ edit: true, module: 'projects' });
  const { id } = await ctx.params;
  await assertProjectAccess(u, id);
  const { enabled } = await body<{ enabled?: unknown }>(req);
  if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled must be true or false');
  const r = await setPoSection(u, id, enabled);
  return ok({ ...r, project: (await lockState(u)).decorate(r.project) });
});
