import { audit, body, handler, ok, requireUser } from '@/server/auth';
import { getHidden, setHiddenFrom } from '@/server/projectLock';
import { getStore, HttpError } from '@/server/store';

type Ctx = { params: Promise<{ id: string }> };

/** Admin: the accounts (emails) this project is hidden from. */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  await requireUser({ admin: true, edit: true });
  const { id } = await ctx.params;
  return ok({ emails: (await getHidden())[id] ?? [] });
});

/** Admin: PUT { emails: [...] } hides the project from those accounts; [] shows it to everyone again. */
export const PUT = handler(async (req: Request, ctx: Ctx) => {
  const u = await requireUser({ admin: true, edit: true });
  const { id } = await ctx.params;
  const project = await getStore().getProject(id);
  if (!project) throw new HttpError(404, 'Project not found');
  const { emails } = await body<{ emails?: unknown }>(req);
  if (!Array.isArray(emails) || emails.some((e) => typeof e !== 'string' || e.length > 200)) throw new HttpError(400, 'emails must be a list of email addresses');
  if (emails.map((e) => String(e).trim().toLowerCase()).includes(u.email.toLowerCase())) throw new HttpError(400, 'You cannot hide a project from your own account');
  const saved = await setHiddenFrom(id, emails as string[]);
  await getStore().addAudit([audit(u, { action: 'PROJECT_VISIBILITY_CHANGED', projectId: id, projectName: project.name, newValue: saved.length ? `Hidden from ${saved.join(', ')}` : 'Visible to everyone' })]);
  return ok({ emails: saved });
});
