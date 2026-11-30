import handler from 'vinext/server/app-router-entry';
import { getWorkspaceId } from './lib/workspace/session';

export { WorkspaceSync } from './lib/sync/durable-object';

export default {
  async fetch(request: Request, env: unknown, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (
      url.pathname === '/api/sync' &&
      request.headers.get('upgrade')?.toLowerCase() === 'websocket'
    ) {
      const { id: workspaceId } = await getWorkspaceId(request);
      const ns = (env as { WORKSPACE_SYNC?: DurableObjectNamespace }).WORKSPACE_SYNC;
      if (!ns) {
        return new Response('Realtime sync unavailable', { status: 503 });
      }
      const id = ns.idFromName(workspaceId);
      return ns.get(id).fetch(request);
    }

    return (
      handler as {
        fetch: (req: Request, env: unknown, ctx: ExecutionContext) => Promise<Response>;
      }
    ).fetch(request, env, ctx);
  },
};
