import { loadCloudflareEnv } from '../../../lib/env';
import { getWorkspaceId } from '../../../lib/workspace/session';

export async function GET(request: Request) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  const { id: workspaceId } = await getWorkspaceId(request);
  const env = (await loadCloudflareEnv()) as {
    WORKSPACE_SYNC?: DurableObjectNamespace;
  };

  if (!env.WORKSPACE_SYNC) {
    return new Response('Realtime sync unavailable', { status: 503 });
  }

  const id = env.WORKSPACE_SYNC.idFromName(workspaceId);
  const stub = env.WORKSPACE_SYNC.get(id);
  return stub.fetch(request);
}
