-- Trustee governance directory for Ganga Seva Sangat Trust staging.
-- Additive only: a new Trust-namespaced table and indexes.
-- No Assistance or Production tables/rows are modified.

CREATE TABLE trust_trustees (
  id TEXT PRIMARY KEY,
  full_name_hi TEXT NOT NULL DEFAULT '',
  full_name_en TEXT NOT NULL DEFAULT '',
  role_hi TEXT NOT NULL DEFAULT '',
  role_en TEXT NOT NULL DEFAULT '',
  bio_hi TEXT NOT NULL DEFAULT '',
  bio_en TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 100 CHECK (sort_order BETWEEN 0 AND 9999),
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','APPROVED','PUBLISHED','ARCHIVED')),
  approved_by TEXT NOT NULL DEFAULT '',
  approved_at TEXT,
  published_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'TRUST_ADMIN',
  updated_by TEXT NOT NULL DEFAULT 'TRUST_ADMIN',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (full_name_hi <> '' OR full_name_en <> ''),
  CHECK (role_hi <> '' OR role_en <> ''),
  CHECK (status <> 'PUBLISHED' OR (approved_at IS NOT NULL AND approved_by <> ''))
);

CREATE INDEX idx_trust_trustees_status_sort
  ON trust_trustees(status, sort_order ASC, full_name_en ASC);
CREATE INDEX idx_trust_trustees_updated
  ON trust_trustees(updated_at DESC);
