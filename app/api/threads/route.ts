import { asc, eq } from 'drizzle-orm';
import { getDb } from '../../../db';
import { threads } from '../../../db/schema';
import { checkSameOrigin, getWorkspaceId, setWorkspaceCookie } from '../../../lib/workspace/session';

function serializeRow(row: typeof threads.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    problem: row.problem,
    activeProblem: row.activeProblem,
    results: JSON.parse(row.results || '[]'),
    turns: JSON.parse(row.turns || '[]'),
    photoKey: row.photoKey,
    draftPhotoKey: row.draftPhotoKey,
    updatedAt: row.updatedAt,
  };
}

export async function GET(request: Request) {
  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);

  let db;
  try {
    db = await getDb();
  } catch {
    return Response.json({ workspaceId, threads: [], persistenceAvailable: false }, { headers });
  }

  try {
    const rows = await db
      .select()
      .from(threads)
      .where(eq(threads.userId, workspaceId))
      .orderBy(asc(threads.id));

    return Response.json(
      { workspaceId, threads: rows.map(serializeRow), persistenceAvailable: true },
      { headers },
    );
  } catch (e) {
    return Response.json(
      { workspaceId, threads: [], persistenceAvailable: false, error: e instanceof Error ? e.message : 'Database query failed.' },
      { status: 500, headers },
    );
  }
}

export async function POST(request: Request) {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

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

  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 200) : 'New problem';
  const problem = typeof body.problem === 'string' ? body.problem.slice(0, 9000) : '';
  const activeProblem = typeof body.activeProblem === 'string' ? body.activeProblem.slice(0, 9000) : '';
  const results = Array.isArray(body.results) ? JSON.stringify(body.results) : '[]';
  const turns = Array.isArray(body.turns) ? JSON.stringify(body.turns) : '[]';
  const photoKey = typeof body.photoKey === 'string' && body.photoKey ? body.photoKey : null;
  const draftPhotoKey = typeof body.draftPhotoKey === 'string' && body.draftPhotoKey ? body.draftPhotoKey : null;

  const [created] = await db
    .insert(threads)
    .values({
      userId: workspaceId,
      title,
      problem,
      activeProblem,
      results,
      turns,
      photoKey,
      draftPhotoKey,
      updatedAt: new Date().toISOString(),
    })
    .returning();

  return Response.json({ thread: serializeRow(created) }, { status: 201, headers });
}
