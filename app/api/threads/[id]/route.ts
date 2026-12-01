import { and, eq } from 'drizzle-orm';
import { getBucket, getDb } from '../../../../db';
import { threads } from '../../../../db/schema';
import { serializeThread, threadFields } from '../../../../lib/threads';
import { notifyWorkspaceSync } from '../../../../lib/sync/notify';
import { checkSameOrigin, getWorkspaceId, setWorkspaceCookie } from '../../../../lib/workspace/session';

type Context = { params: Promise<{ id: string }> };

// Shared setup: same-origin check, thread id, and the caller's workspace cookie.
async function open(request: Request, context: Context) {
  const originError = checkSameOrigin(request);
  if (originError) return { error: originError };
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) return { error: Response.json({ error: 'Invalid thread id.' }, { status: 400 }) };
  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);
  return { id, workspaceId, headers };
}

export async function PATCH(request: Request, context: Context) {
  const ctx = await open(request, context);
  if (ctx.error) return ctx.error;

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request data.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid thread data.' }, { status: 400 });

  const [row] = await (await getDb())
    .update(threads)
    .set({ ...threadFields(body as Record<string, unknown>), updatedAt: new Date().toISOString() })
    .where(and(eq(threads.id, ctx.id), eq(threads.userId, ctx.workspaceId)))
    .returning();
  if (!row) return Response.json({ error: 'Thread not found.' }, { status: 404, headers: ctx.headers });
  await notifyWorkspaceSync(ctx.workspaceId, request.headers.get('x-client-id'));
  return Response.json({ thread: serializeThread(row) }, { headers: ctx.headers });
}

export async function DELETE(request: Request, context: Context) {
  const ctx = await open(request, context);
  if (ctx.error) return ctx.error;

  const [row] = await (await getDb()).delete(threads).where(and(eq(threads.id, ctx.id), eq(threads.userId, ctx.workspaceId))).returning();
  if (!row) return Response.json({ error: 'Thread not found.' }, { status: 404, headers: ctx.headers });
  const keys = [row.photoKey, row.draftPhotoKey].filter((k): k is string => Boolean(k));
  if (keys.length) await (await getBucket()).delete(keys);
  await notifyWorkspaceSync(ctx.workspaceId, request.headers.get('x-client-id'));
  return Response.json({ ok: true }, { headers: ctx.headers });
}
