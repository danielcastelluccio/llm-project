import type { threads } from '../db/schema';

function parse(raw: string | null, fallback: unknown) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

export function serializeThread(row: typeof threads.$inferSelect) {
  return {
    id: row.id, title: row.title, problem: row.problem, activeProblem: row.activeProblem,
    results: parse(row.results, []), turns: parse(row.turns, []),
    photoKey: row.photoKey, draftPhotoKey: row.draftPhotoKey,
    practiceState: parse(row.practiceState, null), updatedAt: row.updatedAt,
  };
}

// Pull the writable fields out of a request body; absent fields stay undefined so PATCH can skip them.
export function threadFields(body: Record<string, unknown>): Partial<typeof threads.$inferInsert> {
  const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  const fields: Partial<typeof threads.$inferInsert> = {};
  if (typeof body.title === 'string') fields.title = body.title.trim().slice(0, 200) || 'New problem';
  if (typeof body.problem === 'string') fields.problem = body.problem.slice(0, 9000);
  if (typeof body.activeProblem === 'string') fields.activeProblem = body.activeProblem.slice(0, 9000);
  if (Array.isArray(body.results)) fields.results = JSON.stringify(body.results);
  if (Array.isArray(body.turns)) fields.turns = JSON.stringify(body.turns);
  if (body.photoKey === null || typeof body.photoKey === 'string') fields.photoKey = body.photoKey || null;
  if (body.draftPhotoKey === null || typeof body.draftPhotoKey === 'string') fields.draftPhotoKey = body.draftPhotoKey || null;
  if ('practiceState' in body) fields.practiceState = isObject(body.practiceState) ? JSON.stringify(body.practiceState) : null;
  return fields;
}
