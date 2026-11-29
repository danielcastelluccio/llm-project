export async function loadCloudflareEnv(): Promise<Cloudflare.Env> {
  try {
    const specifier = 'cloudflare:workers';
    const mod = (await import(/* @vite-ignore */ specifier)) as { env?: Cloudflare.Env };
    return mod.env ?? {};
  } catch {
    return {};
  }
}

export async function getEnvVar(name: keyof Cloudflare.Env & string): Promise<string | undefined> {
  const cfEnv = await loadCloudflareEnv();
  const cfValue = cfEnv[name];
  if (typeof cfValue === 'string' && cfValue) return cfValue;
  if (typeof process !== 'undefined' && process.env?.[name]) return process.env[name];
  return undefined;
}
