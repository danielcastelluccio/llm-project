import { asc, eq } from 'drizzle-orm';
import { getDb } from '../../../db';
import { threads } from '../../../db/schema';
import { serializeThread, threadFields } from '../../../lib/threads';
import { notifyWorkspaceSync } from '../../../lib/sync/notify';
import { checkSameOrigin, getWorkspaceId, setWorkspaceCookie } from '../../../lib/workspace/session';

export async function GET(request: Request) {
  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);
  try {
    const rows = await (await getDb()).select().from(threads).where(eq(threads.userId, workspaceId)).orderBy(asc(threads.id));
    return Response.json({ workspaceId, threads: rows.map(serializeThread), persistenceAvailable: true }, { headers });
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

  const [created] = await (await getDb()).insert(threads).values({ ...threadFields(body as Record<string, unknown>), userId: workspaceId }).returning();
  await notifyWorkspaceSync(workspaceId, request.headers.get('x-client-id'));
  return Response.json({ thread: serializeThread(created) }, { status: 201, headers });
}
