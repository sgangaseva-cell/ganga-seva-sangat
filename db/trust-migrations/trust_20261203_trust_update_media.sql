-- Add Trust Updates media metadata. Media bytes live in the private staging R2 bucket.
-- Additive-only schema change. Existing poster_url records remain valid.
ALTER TABLE trust_updates ADD COLUMN media_key TEXT NOT NULL DEFAULT '';
ALTER TABLE trust_updates ADD COLUMN media_type TEXT NOT NULL DEFAULT '';
ALTER TABLE trust_updates ADD COLUMN media_content_type TEXT NOT NULL DEFAULT '';
ALTER TABLE trust_updates ADD COLUMN media_size INTEGER NOT NULL DEFAULT 0;
