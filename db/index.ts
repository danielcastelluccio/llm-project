import { drizzle } from "drizzle-orm/d1";
import { loadCloudflareEnv } from "../lib/env";
import * as schema from "./schema";

export async function getDb() {
  const env = await loadCloudflareEnv();
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Configure the `DB` D1 binding in wrangler.jsonc or your Cloudflare Worker settings."
    );
  }

  return drizzle(env.DB, { schema });
}

export async function getBucket() {
  const env = await loadCloudflareEnv();
  if (!env.BUCKET) {
    throw new Error(
      "Cloudflare R2 binding `BUCKET` is unavailable. Configure the `BUCKET` R2 binding in wrangler.jsonc or your Cloudflare Worker settings."
    );
  }

  return env.BUCKET;
}
