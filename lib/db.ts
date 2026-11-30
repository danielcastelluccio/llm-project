import { getCloudflareContext } from '@opennextjs/cloudflare';

// Threads live in D1 and photos in R2; both are bindings declared in wrangler.jsonc.
export async function getDb(): Promise<D1Database> {
  return (await getCloudflareContext({ async: true })).env.DB;
}

export async function getBucket(): Promise<R2Bucket> {
  return (await getCloudflareContext({ async: true })).env.BUCKET;
}

export type ThreadRow = {
  id: number; title: string; problem: string; active_problem: string; results: string; turns: string;
  photo_key: string | null; draft_photo_key: string | null; practice_state: string | null; updated_at: string;
};

function parse(raw: string | null, fallback: unknown) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

export function serializeThread(row: ThreadRow) {
  return {
    id: row.id, title: row.title, problem: row.problem, activeProblem: row.active_problem,
    results: parse(row.results, []), turns: parse(row.turns, []),
    photoKey: row.photo_key, draftPhotoKey: row.draft_photo_key,
    practiceState: parse(row.practice_state, null), updatedAt: row.updated_at,
  };
}

// Pull the writable fields out of a request body; absent fields stay undefined so PATCH can skip them.
export function threadFields(body: Record<string, unknown>) {
  const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  const fields: Record<string, string | null> = {};
  if (typeof body.title === 'string') fields.title = body.title.trim().slice(0, 200) || 'New problem';
  if (typeof body.problem === 'string') fields.problem = body.problem.slice(0, 9000);
  if (typeof body.activeProblem === 'string') fields.active_problem = body.activeProblem.slice(0, 9000);
  if (Array.isArray(body.results)) fields.results = JSON.stringify(body.results);
  if (Array.isArray(body.turns)) fields.turns = JSON.stringify(body.turns);
  if (body.photoKey === null || typeof body.photoKey === 'string') fields.photo_key = body.photoKey || null;
  if (body.draftPhotoKey === null || typeof body.draftPhotoKey === 'string') fields.draft_photo_key = body.draftPhotoKey || null;
  if ('practiceState' in body) fields.practice_state = isObject(body.practiceState) ? JSON.stringify(body.practiceState) : null;
  return fields;
}
