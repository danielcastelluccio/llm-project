import { getCloudflareContext } from '@opennextjs/cloudflare';

// Worker bindings and secrets first, then process.env (.env.local during `next dev`, plain node in tests).
export async function getEnvVar(name: string): Promise<string | undefined> {
  try {
    const value = (await getCloudflareContext({ async: true })).env[name as keyof CloudflareEnv];
    if (typeof value === 'string' && value) return value;
  } catch { /* not running in a Worker or next dev */ }
  return process.env[name] || undefined;
}
