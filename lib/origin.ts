// A browser's Origin must match the host it actually requested; request.url can name a different host (localhost vs 127.0.0.1).
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
  try { return new URL(origin).host === host; } catch { return false; }
}
