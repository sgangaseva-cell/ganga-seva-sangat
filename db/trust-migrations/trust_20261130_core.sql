-- GSS Trust Website module for the shared KSA STAGING D1.
-- Additive only: creates Trust-namespaced tables and indexes.
-- Does not alter or reference KSA application tables or rows.

CREATE TABLE trust_enquiries (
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

CREATE TABLE trust_volunteer_applications (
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

CREATE TABLE trust_seva_requests (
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

CREATE TABLE trust_messages (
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

CREATE TABLE trust_updates (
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
  published_at TEXT
);

CREATE INDEX idx_trust_enquiries_status_created
  ON trust_enquiries(status, created_at DESC);
CREATE INDEX idx_trust_volunteers_status_created
  ON trust_volunteer_applications(status, created_at DESC);
CREATE INDEX idx_trust_seva_status_created
  ON trust_seva_requests(status, created_at DESC);
CREATE INDEX idx_trust_messages_record_created
  ON trust_messages(record_type, record_id, created_at DESC);
CREATE INDEX idx_trust_messages_created
  ON trust_messages(created_at DESC);
CREATE INDEX idx_trust_updates_status_published
  ON trust_updates(status, published_at DESC);
