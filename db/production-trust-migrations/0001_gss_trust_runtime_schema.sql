-- Production-only GSS Trust runtime schema.
-- Schema-only: this file intentionally contains CREATE TABLE / CREATE INDEX only.
-- No Trustee seed rows, UPDATE, INSERT, DELETE, profile renames or archive operations.
-- Apply only to an owner-approved, verified-empty Production D1 after backup/restore review.

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor TEXT DEFAULT 'ADMIN',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  details_json TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trust_enquiries (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT 'GENERAL',
  message TEXT NOT NULL,
  consent INTEGER NOT NULL CHECK (consent IN (0,1)),
  consent_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW','IN_REVIEW','RESPONDED','CLOSED')),
  source TEXT NOT NULL DEFAULT 'TRUST_WEBSITE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trust_volunteer_applications (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  seva_interest TEXT NOT NULL DEFAULT '',
  availability TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  consent INTEGER NOT NULL CHECK (consent IN (0,1)),
  consent_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW','CONTACTED','APPROVED','DECLINED')),
  source TEXT NOT NULL DEFAULT 'TRUST_WEBSITE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trust_seva_requests (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  seva_type TEXT NOT NULL,
  event_date TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  consent INTEGER NOT NULL CHECK (consent IN (0,1)),
  consent_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW','IN_PROGRESS','COMPLETED','CLOSED')),
  source TEXT NOT NULL DEFAULT 'TRUST_WEBSITE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trust_messages (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  record_type TEXT NOT NULL
    CHECK (record_type IN ('ENQUIRY','VOLUNTEER','SEVA','UPDATE')),
  channel TEXT NOT NULL DEFAULT 'WEB_FORM',
  direction TEXT NOT NULL DEFAULT 'INBOUND'
    CHECK (direction IN ('INBOUND','OUTBOUND','INTERNAL')),
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'RECEIVED',
  provider_ref TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'TRUST_PUBLIC',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trust_updates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  event_date TEXT NOT NULL DEFAULT '',
  event_time TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  poster_url TEXT NOT NULL DEFAULT '',
  external_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  created_by TEXT NOT NULL DEFAULT 'TRUST_ADMIN',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  media_key TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT '',
  media_content_type TEXT NOT NULL DEFAULT '',
  media_size INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS trust_trustees (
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
  slug TEXT NOT NULL DEFAULT '',
  profile_type TEXT NOT NULL DEFAULT 'TRUSTEE',
  photo_data BLOB,
  photo_content_type TEXT,
  photo_size INTEGER NOT NULL DEFAULT 0,
  CHECK (full_name_hi <> '' OR full_name_en <> ''),
  CHECK (role_hi <> '' OR role_en <> ''),
  CHECK (status <> 'PUBLISHED' OR (approved_at IS NOT NULL AND approved_by <> ''))
);

CREATE TABLE IF NOT EXISTS trust_ai_daily_usage (
  utc_day TEXT PRIMARY KEY NOT NULL CHECK(length(utc_day) = 10),
  requests INTEGER NOT NULL DEFAULT 0 CHECK(requests >= 0 AND requests <= 25),
  reserved_neurons INTEGER NOT NULL DEFAULT 0 CHECK(reserved_neurons >= 0 AND reserved_neurons <= 5000),
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gss_trust_audit_entity_created
  ON audit_logs(entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_enquiries_status_created
  ON trust_enquiries(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_volunteers_status_created
  ON trust_volunteer_applications(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_seva_status_created
  ON trust_seva_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_messages_record_created
  ON trust_messages(record_type, record_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_messages_created
  ON trust_messages(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_updates_status_published
  ON trust_updates(status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_trust_trustees_status_sort
  ON trust_trustees(status, sort_order ASC, full_name_en ASC);

CREATE INDEX IF NOT EXISTS idx_trust_trustees_updated
  ON trust_trustees(updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_trust_trustees_slug
  ON trust_trustees(slug);
