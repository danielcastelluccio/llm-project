import { getEnvVar } from '../../../lib/env';

export async function GET() {
  const key = await getEnvVar('OPENAI_API_KEY');
  return Response.json({ liveConfigured: Boolean(key) }, { headers: { 'Cache-Control': 'no-store' } });
}
