import { loadCloudflareEnv } from '../env';

export async function notifyWorkspaceSync(workspaceId: string, senderId?: string | null) {
  try {
    const env = (await loadCloudflareEnv()) as {
      WORKSPACE_SYNC?: DurableObjectNamespace;
    };
    if (!env.WORKSPACE_SYNC) return;
    const id = env.WORKSPACE_SYNC.idFromName(workspaceId);
    const stub = env.WORKSPACE_SYNC.get(id);
    await stub.fetch('https://sync/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderId: senderId ?? null }),
    });
  } catch {
    // Gracefully degrade when Durable Objects are unavailable (e.g. local dev)
  }
}
