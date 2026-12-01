import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * Broadcasts a workspace thread-update notification to all other connected
 * WebSocket clients via the WorkspaceSync Durable Object.
 * Gracefully degrades when Durable Objects are unavailable (e.g. `next dev` or unit tests).
 */
export async function notifyWorkspaceSync(workspaceId: string, senderId?: string | null): Promise<void> {
  // Internal Durable Objects defined in worker.ts are not loaded by `next dev`'s workerd proxy.
  if (process.env.NODE_ENV === 'development') return;
  try {
    const { env } = await getCloudflareContext({ async: true });
    if (!env.WORKSPACE_SYNC) return;
    const id = env.WORKSPACE_SYNC.idFromName(workspaceId);
    const stub = env.WORKSPACE_SYNC.get(id);
    await stub.fetch('https://sync/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderId: senderId ?? null }),
    });
  } catch {
    // Gracefully degrade when Durable Objects are unavailable (e.g. local dev / tests)
  }
}
