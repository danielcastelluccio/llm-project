CREATE TABLE threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'New problem',
  problem TEXT NOT NULL DEFAULT '',
  active_problem TEXT NOT NULL DEFAULT '',
  results TEXT NOT NULL DEFAULT '[]',
  turns TEXT NOT NULL DEFAULT '[]',
  photo_key TEXT,
  draft_photo_key TEXT,
  practice_state TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX threads_user ON threads (user_id);
