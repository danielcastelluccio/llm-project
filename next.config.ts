import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {};

// Gives `next dev` local D1 and R2 bindings without internal DOs that only run in worker.ts.
initOpenNextCloudflareForDev({ configPath: './wrangler.dev.jsonc' });

export default nextConfig;
