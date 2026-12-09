-- Standalone GSS Trust D1 bootstrap.
-- The shared KSA staging database already has this generic table; a separate
-- Trust-only D1 needs its own copy of the same contract for Trust audit history.
-- IF NOT EXISTS preserves an existing table and every existing audit record.
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor TEXT DEFAULT 'ADMIN',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  details_json TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
