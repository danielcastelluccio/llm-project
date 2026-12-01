import openNextWorker from './.open-next/worker.js';
import { getWorkspaceId } from './lib/workspace/session';

const worker = {
  async fetch(request: Request, env: CloudflareEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (
      url.pathname === '/api/sync' &&
      request.headers.get('upgrade')?.toLowerCase() === 'websocket'
    ) {
      const { id: workspaceId } = await getWorkspaceId(request, env);
      if (!env.WORKSPACE_SYNC) {
        return new Response('Realtime sync unavailable', { status: 503 });
      }
      const id = env.WORKSPACE_SYNC.idFromName(workspaceId);
      return env.WORKSPACE_SYNC.get(id).fetch(request);
    }

    return (
      openNextWorker as {
        fetch: (req: Request, env: CloudflareEnv, ctx: ExecutionContext) => Promise<Response>;
      }
    ).fetch(request, env, ctx);
  },
};

export default worker;
