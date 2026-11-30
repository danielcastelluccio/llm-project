import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

// Threads live in D1 (queried through drizzle) and photos in R2; both are bindings declared in wrangler.jsonc.
export async function getDb() {
  return drizzle((await getCloudflareContext({ async: true })).env.DB, { schema });
}

export async function getBucket() {
  return (await getCloudflareContext({ async: true })).env.BUCKET;
}
