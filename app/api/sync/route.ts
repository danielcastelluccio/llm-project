import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getWorkspaceId } from '../../../lib/workspace/session';

export async function GET(request: Request) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  // Internal Durable Objects defined in worker.ts are not loaded by `next dev`'s workerd proxy.
  if (process.env.NODE_ENV === 'development') {
    return new Response('Realtime sync unavailable', { status: 503 });
  }

  const { id: workspaceId } = await getWorkspaceId(request);
  let ns: DurableObjectNamespace | undefined;
  try {
    ns = (await getCloudflareContext({ async: true })).env.WORKSPACE_SYNC;
  } catch {
    ns = undefined;
  }

  if (!ns) {
    return new Response('Realtime sync unavailable', { status: 503 });
  }

  const id = ns.idFromName(workspaceId);
  return ns.get(id).fetch(request);
}
