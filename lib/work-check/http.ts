import { fileToDataUrl, imageUploadError, MAX_IMAGE_BYTES } from '../uploads/limits';
import type { TutorImage } from '../tutor/contract';
import { submissionModes, type SubmissionMode } from './contract';

export class WorkRequestError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function readLimited(request: Request, limit: number) {
  if (Number(request.headers.get('content-length') || 0) > limit) {
    throw new WorkRequestError('Request too large.', 413);
  }

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let length = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw new WorkRequestError('Request too large.', 413);
    }
    chunks.push(value);
  }

  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

export function assertOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    throw new WorkRequestError('Invalid request origin.', 403);
  }
}

export function failure(error: unknown) {
  const message =
    error instanceof Error && error.name === 'TimeoutError'
      ? 'The work checker took too long. Your input is preserved; please retry.'
      : error instanceof SyntaxError
        ? 'Invalid request data.'
        : error instanceof Error
          ? error.message
          : 'The request could not be completed.';

  return Response.json(
    { error: message },
    {
      status: error instanceof WorkRequestError ? error.status : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}

export async function readInterpretationRequest(request: Request) {
  assertOrigin(request);
  const multipart = request.headers.get('content-type')?.startsWith('multipart/form-data');
  const bytes = await readLimited(request, multipart ? 11 * 1024 * 1024 : 60000);

  let problem: unknown;
  let work: unknown;
  let mode: unknown;
  let problemImage: TutorImage | undefined;
  let workImage: TutorImage | undefined;

  try {
    if (multipart) {
      const form = await new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body: bytes,
      }).formData();

      problem = form.get('problem') ?? '';
      work = form.get('work') ?? '';
      mode = form.get('mode') ?? undefined;

      async function image(name: string) {
        const values = form.getAll(name);
        if (values.length > 1) {
          throw new WorkRequestError('Attach at most one photo per field.');
        }
        const file = values[0];
        if (file === undefined) return undefined;
        if (typeof file === 'string') {
          throw new WorkRequestError('Invalid photo attachment.');
        }
        const error = imageUploadError(file);
        if (error) {
          throw new WorkRequestError(error, file.size > MAX_IMAGE_BYTES ? 413 : 400);
        }
        return { dataUrl: await fileToDataUrl(file) };
      }

      problemImage = await image('problem_image');
      workImage = await image('work_image');
    } else {
      const value = JSON.parse(new TextDecoder().decode(bytes));
      problem = value?.problem;
      work = value?.work ?? '';
      mode = value?.mode;
    }
  } catch (error) {
    if (error instanceof WorkRequestError) throw error;
    throw new WorkRequestError('Invalid submission data.');
  }

  if (
    typeof problem !== 'string' ||
    problem.length > 9000 ||
    typeof work !== 'string' ||
    work.length > 6000
  ) {
    throw new WorkRequestError('Use up to 9,000 characters for your problem and optional work.');
  }

  if (mode !== undefined && !submissionModes.includes(mode as SubmissionMode)) {
    throw new WorkRequestError('Choose solve or evaluate.');
  }

  if (!problem.trim() && !problemImage && !workImage) {
    throw new WorkRequestError('Add the original problem or a photo containing it.');
  }

  return {
    problem: problem.trim(),
    work: work.trim(),
    mode: (mode as SubmissionMode | undefined) ?? 'evaluate',
    problemImage,
    workImage,
  };
}

export async function readDisputeRequest(request: Request) {
  assertOrigin(request);
  const multipart = request.headers.get('content-type')?.startsWith('multipart/form-data');
  const bytes = await readLimited(request, multipart ? 11 * 1024 * 1024 : 40000);

  let body: Record<string, unknown> = {};
  let workImage: TutorImage | undefined;

  try {
    if (multipart) {
      const form = await new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body: bytes,
      }).formData();

      for (const name of ['problem', 'work', 'previous', 'reason']) {
        body[name] = form.get(name) ?? '';
      }

      const files = form.getAll('work_image');
      if (files.length > 1) {
        throw new WorkRequestError('Attach at most one photo.');
      }

      const file = files[0];
      if (file !== undefined) {
        if (typeof file === 'string') {
          throw new WorkRequestError('Invalid photo attachment.');
        }
        const error = imageUploadError(file);
        if (error) {
          throw new WorkRequestError(error, file.size > MAX_IMAGE_BYTES ? 413 : 400);
        }
        workImage = { dataUrl: await fileToDataUrl(file) };
      }
    } else {
      body = JSON.parse(new TextDecoder().decode(bytes));
      if (!body || typeof body !== 'object') throw Error();
    }
  } catch (error) {
    if (error instanceof WorkRequestError) throw error;
    throw new WorkRequestError('Invalid request data.');
  }

  const field = (name: string, max: number, required = true) => {
    const value = body[name];
    if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
      throw new WorkRequestError(
        `Provide ${name} (at most ${max.toLocaleString('en-US')} characters).`,
      );
    }
    return value.trim();
  };

  return {
    problem: field('problem', 9000),
    work: field('work', 6000, !workImage),
    previous: field('previous', 12000),
    reason: field('reason', 2000),
    workImage,
  };
}
