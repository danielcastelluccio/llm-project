import { getBucket, getDb, serializeThread, threadFields, type ThreadRow } from '../../../../lib/db';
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

  const fields = { ...threadFields(body as Record<string, unknown>), updated_at: new Date().toISOString() };
  const row = await (await getDb())
    .prepare(`UPDATE threads SET ${Object.keys(fields).map(c => `${c} = ?`).join(', ')} WHERE id = ? AND user_id = ? RETURNING *`)
    .bind(...Object.values(fields), ctx.id, ctx.workspaceId)
    .first<ThreadRow>();
  if (!row) return Response.json({ error: 'Thread not found.' }, { status: 404, headers: ctx.headers });
  return Response.json({ thread: serializeThread(row) }, { headers: ctx.headers });
}

export async function DELETE(request: Request, context: Context) {
  const ctx = await open(request, context);
  if (ctx.error) return ctx.error;

  const row = await (await getDb()).prepare('DELETE FROM threads WHERE id = ? AND user_id = ? RETURNING *').bind(ctx.id, ctx.workspaceId).first<ThreadRow>();
  if (!row) return Response.json({ error: 'Thread not found.' }, { status: 404, headers: ctx.headers });
  const keys = [row.photo_key, row.draft_photo_key].filter((k): k is string => Boolean(k));
  if (keys.length) await (await getBucket()).delete(keys);
  return Response.json({ ok: true }, { headers: ctx.headers });
}
