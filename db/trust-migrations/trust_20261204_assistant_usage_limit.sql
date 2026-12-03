-- Strict daily AI usage guard for the public Trust Seva Sahayak.
-- Aggregate counters only: no prompts, answers, IP addresses or personal data.
-- Ordered after the already-applied legacy profile retirement migration.
-- Preserve unrelated archived or non-public profiles; this table is only a quota ledger.
CREATE TABLE trust_ai_daily_usage (
  utc_day TEXT PRIMARY KEY NOT NULL CHECK(length(utc_day) = 10),
  requests INTEGER NOT NULL DEFAULT 0 CHECK(requests >= 0 AND requests <= 25),
  reserved_neurons INTEGER NOT NULL DEFAULT 0 CHECK(reserved_neurons >= 0 AND reserved_neurons <= 5000),
  updated_at TEXT NOT NULL
);
