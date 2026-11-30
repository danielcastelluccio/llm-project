import { getBucket } from '../../../../lib/db';
import { getWorkspaceId } from '../../../../lib/workspace/session';

export async function GET(request: Request, context: { params: Promise<{ key: string[] }> }) {
  const { id: workspaceId } = await getWorkspaceId(request);
  const { key: segments } = await context.params;
  const key = segments.join('/');

  if (!key.startsWith(`${workspaceId}/`)) {
    return Response.json({ error: 'Forbidden.' }, { status: 403 });
  }

  let bucket;
  try {
    bucket = await getBucket();
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Storage unavailable.' }, { status: 503 });
  }

  const object = await bucket.get(key);
  if (!object) return Response.json({ error: 'Image not found.' }, { status: 404 });

  const headers = new Headers();
  headers.set('Content-Type', object.httpMetadata?.contentType ?? 'application/octet-stream');
  headers.set('Cache-Control', 'private, max-age=3600');
  if (object.customMetadata?.filename) {
    headers.set('X-Image-Filename', object.customMetadata.filename);
  }
  return new Response(object.body, { headers });
}
