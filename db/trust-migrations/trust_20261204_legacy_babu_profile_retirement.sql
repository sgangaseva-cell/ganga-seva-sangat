-- Retire the incorrect legacy Babu Yadav public profile slug.
-- If the live row has been corrected to Aman Rai, preserve that person and re-key only the URL.
-- If this runs on a fresh database, delete only the exact original Babu Yadav seed row.
INSERT OR IGNORE INTO audit_logs (id,actor,action,entity_type,entity_id,details_json,created_at)
SELECT 'TRUST-AUD-LEGACY-BABU-RENAME-20261204','TRUST_ADMIN','RENAME_SLUG','trust_trustee',id,
'{"old_slug":"babu-yadav","new_slug":"aman-rai","reason":"Retired the incorrect legacy Babu Yadav public URL while preserving the active Aman Rai profile."}',
strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM trust_trustees
WHERE id='TRT-BABU' AND slug='babu-yadav' AND full_name_en='Aman Rai'
  AND NOT EXISTS (SELECT 1 FROM trust_trustees WHERE slug='aman-rai' AND id<>'TRT-BABU');

UPDATE trust_trustees
SET slug='aman-rai',updated_by='TRUST_ADMIN',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id='TRT-BABU' AND slug='babu-yadav' AND full_name_en='Aman Rai'
  AND NOT EXISTS (SELECT 1 FROM trust_trustees WHERE slug='aman-rai' AND id<>'TRT-BABU');

INSERT OR IGNORE INTO audit_logs (id,actor,action,entity_type,entity_id,details_json,created_at)
SELECT 'TRUST-AUD-LEGACY-BABU-DELETE-20261204','TRUST_ADMIN','DELETE','trust_trustee',id,
'{"reason":"Owner-requested permanent removal of the legacy Babu Yadav profile.","record_deleted":true}',
strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM trust_trustees
WHERE id='TRT-BABU' AND slug='babu-yadav' AND full_name_en='Babu Yadav' AND full_name_hi='बाबू यादव';

DELETE FROM trust_trustees
WHERE id='TRT-BABU' AND slug='babu-yadav' AND full_name_en='Babu Yadav' AND full_name_hi='बाबू यादव';
