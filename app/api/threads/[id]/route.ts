import { and, eq } from 'drizzle-orm';
import { getBucket, getDb } from '../../../../db';
import { threads } from '../../../../db/schema';
import { checkSameOrigin, getWorkspaceId, setWorkspaceCookie } from '../../../../lib/workspace/session';
import { notifyWorkspaceSync } from '../../../../lib/sync/notify';

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return Response.json({ error: 'Invalid thread id.' }, { status: 400 });

  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return Response.json({ error: 'Invalid thread data.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid request data.' }, { status: 400 });
  }

  let db;
  try {
    db = await getDb();
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Database unavailable.' }, { status: 503 });
  }

  const updates: Partial<typeof threads.$inferInsert> = { updatedAt: new Date().toISOString() };
  if (typeof body.title === 'string') updates.title = body.title.trim().slice(0, 200) || 'New problem';
  if (typeof body.problem === 'string') updates.problem = body.problem.slice(0, 9000);
  if (typeof body.activeProblem === 'string') updates.activeProblem = body.activeProblem.slice(0, 9000);
  if (Array.isArray(body.results)) updates.results = JSON.stringify(body.results);
  if (Array.isArray(body.turns)) updates.turns = JSON.stringify(body.turns);
  if (body.photoKey === null || typeof body.photoKey === 'string') updates.photoKey = body.photoKey;
  if (body.draftPhotoKey === null || typeof body.draftPhotoKey === 'string') updates.draftPhotoKey = body.draftPhotoKey;
  if ('practiceState' in body) {
    updates.practiceState = body.practiceState && typeof body.practiceState === 'object' && !Array.isArray(body.practiceState) ? JSON.stringify(body.practiceState) : null;
  }

  const [updated] = await db
    .update(threads)
    .set(updates)
    .where(and(eq(threads.id, id), eq(threads.userId, workspaceId)))
    .returning();

  if (!updated) return Response.json({ error: 'Thread not found.' }, { status: 404, headers });

  await notifyWorkspaceSync(workspaceId, request.headers.get('x-client-id'));

  return Response.json(
    {
      thread: {
        id: updated.id,
        title: updated.title,
        problem: updated.problem,
        activeProblem: updated.activeProblem,
        results: JSON.parse(updated.results || '[]'),
        turns: JSON.parse(updated.turns || '[]'),
        photoKey: updated.photoKey,
        draftPhotoKey: updated.draftPhotoKey,
        practiceState: (() => { try { return updated.practiceState ? JSON.parse(updated.practiceState) : null; } catch { return null; } })(),
        updatedAt: updated.updatedAt,
      },
    },
    { headers },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return Response.json({ error: 'Invalid thread id.' }, { status: 400 });

  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);

  let db;
  try {
    db = await getDb();
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Database unavailable.' }, { status: 503 });
  }

  const [deleted] = await db
    .delete(threads)
    .where(and(eq(threads.id, id), eq(threads.userId, workspaceId)))
    .returning();

  if (!deleted) return Response.json({ error: 'Thread not found.' }, { status: 404, headers });

  await notifyWorkspaceSync(workspaceId, request.headers.get('x-client-id'));

  const keys = [deleted.photoKey, deleted.draftPhotoKey].filter((k): k is string => Boolean(k));
  if (keys.length > 0) {
    try {
      const bucket = await getBucket();
      await Promise.all(keys.map(k => bucket.delete(k)));
    } catch { /* ignore if R2 is unavailable */ }
  }

  return Response.json({ ok: true }, { headers });
}
