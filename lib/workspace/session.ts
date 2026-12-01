import { getEnvVar } from '../env';
import { isSameOrigin } from '../origin';

const COOKIE_NAME = 'mt_workspace';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getSecret(env?: Partial<CloudflareEnv>): Promise<string> {
  return (
    (typeof env?.WORKSPACE_SECRET === 'string' && env.WORKSPACE_SECRET) ||
    (typeof env?.OPENAI_API_KEY === 'string' && env.OPENAI_API_KEY) ||
    (await getEnvVar('WORKSPACE_SECRET')) ||
    (await getEnvVar('OPENAI_API_KEY')) ||
    'math-tutor-local-workspace-secret'
  );
}

async function sign(value: string, env?: Partial<CloudflareEnv>): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(await getSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name) out[name] = decodeURIComponent(val);
  }
  return out;
}

export function isValidWorkspaceId(id: unknown): id is string {
  return typeof id === 'string' && UUID_RE.test(id.trim());
}

export async function getWorkspaceId(request: Request, env?: Partial<CloudflareEnv>): Promise<{ id: string; isNew: boolean }> {
  const raw = parseCookies(request.headers.get('cookie'))[COOKIE_NAME];
  if (raw) {
    const dot = raw.lastIndexOf('.');
    if (dot > 0) {
      const id = raw.slice(0, dot);
      const sig = raw.slice(dot + 1);
      if (isValidWorkspaceId(id) && timingSafeEqual(sig, await sign(id, env))) {
        return { id, isNew: false };
      }
    }
  }
  return { id: crypto.randomUUID(), isNew: true };
}

export async function setWorkspaceCookie(headers: Headers, workspaceId: string, request: Request): Promise<void> {
  const token = `${workspaceId}.${await sign(workspaceId)}`;
  const isHttps = new URL(request.url).protocol === 'https:';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=31536000',
  ];
  if (isHttps) parts.push('Secure');
  headers.append('Set-Cookie', parts.join('; '));
}

export function checkSameOrigin(request: Request): Response | null {
  return isSameOrigin(request) ? null : Response.json({ error: 'Invalid request origin.' }, { status: 403 });
}
