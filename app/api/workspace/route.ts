import { checkSameOrigin, getWorkspaceId, isValidWorkspaceId, setWorkspaceCookie } from '../../../lib/workspace/session';

export async function GET(request: Request) {
  const { id, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, id, request);
  return Response.json({ workspaceId: id }, { headers });
}

export async function POST(request: Request) {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request data.' }, { status: 400 });
  }

  const rawId = typeof body === 'object' && body !== null ? (body as { workspaceId?: unknown }).workspaceId : undefined;
  if (!isValidWorkspaceId(rawId)) {
    return Response.json({ error: 'Enter a valid sync code.' }, { status: 400 });
  }

  const workspaceId = rawId.trim().toLowerCase();
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  await setWorkspaceCookie(headers, workspaceId, request);
  return Response.json({ workspaceId }, { headers });
}
