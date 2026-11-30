import { getBucket } from '../../../lib/db';
import { imageUploadError, MAX_IMAGE_BYTES } from '../../../lib/uploads/limits';
import { checkSameOrigin, getWorkspaceId, setWorkspaceCookie } from '../../../lib/workspace/session';

export async function POST(request: Request) {
  const originError = checkSameOrigin(request);
  if (originError) return originError;

  const { id: workspaceId, isNew } = await getWorkspaceId(request);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNew) await setWorkspaceCookie(headers, workspaceId, request);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: 'Invalid upload data.' }, { status: 400, headers });
  }

  const file = form.get('file');
  if (!file || typeof file === 'string') {
    return Response.json({ error: 'No image file provided.' }, { status: 400, headers });
  }

  const validationError = imageUploadError(file);
  if (validationError) {
    return Response.json({ error: validationError }, { status: file.size > MAX_IMAGE_BYTES ? 413 : 400, headers });
  }

  let bucket;
  try {
    bucket = await getBucket();
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Storage unavailable.' }, { status: 503, headers });
  }

  const key = `${workspaceId}/${crypto.randomUUID()}`;
  try {
    await bucket.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type, cacheControl: 'private, max-age=31536000' },
      customMetadata: { filename: file.name },
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Storage upload failed.' }, { status: 503, headers });
  }

  return Response.json({ key, name: file.name, type: file.type }, { status: 201, headers });
}
