import { getDb, serializeThread, threadFields, type ThreadRow } from '../../../lib/db';
import { checkSameOrigin, getWorkspaceId, setWorkspaceCookie } from '../../../lib/workspace/session';

export async function GET(request: Request) {
  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);
  try {
    const { results } = await (await getDb()).prepare('SELECT * FROM threads WHERE user_id = ? ORDER BY id').bind(workspaceId).all<ThreadRow>();
    return Response.json({ workspaceId, threads: results.map(serializeThread), persistenceAvailable: true }, { headers });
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

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request data.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid thread data.' }, { status: 400 });

  const fields = { user_id: workspaceId, ...threadFields(body as Record<string, unknown>) };
  const columns = Object.keys(fields);
  const row = await (await getDb())
    .prepare(`INSERT INTO threads (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')}) RETURNING *`)
    .bind(...Object.values(fields))
    .first<ThreadRow>();
  return Response.json({ thread: serializeThread(row!) }, { status: 201, headers });
}
