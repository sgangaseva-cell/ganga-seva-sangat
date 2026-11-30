-- Trustee profiles seeded from the current public Trust website.
-- Six current public cards are preserved: five trustee/office-bearer entries
-- and one clearly classified Seva Team entry. Only Trust-owned table is written.
-- Photo upload stores optimized images as D1 BLOBs, below D1's 2,000,000-byte row limit.

CREATE TABLE trust_trustees (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  profile_type TEXT NOT NULL DEFAULT 'TRUSTEE'
    CHECK (profile_type IN ('TRUSTEE','SEVA_TEAM')),
  full_name_hi TEXT NOT NULL DEFAULT '',
  full_name_en TEXT NOT NULL DEFAULT '',
  role_hi TEXT NOT NULL DEFAULT '',
  role_en TEXT NOT NULL DEFAULT '',
  bio_hi TEXT NOT NULL DEFAULT '',
  bio_en TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  photo_data BLOB,
  photo_content_type TEXT,
  photo_size INTEGER NOT NULL DEFAULT 0 CHECK (photo_size BETWEEN 0 AND 1900000),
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
  CHECK (status <> 'PUBLISHED' OR (approved_at IS NOT NULL AND approved_by <> '')),
  CHECK ((photo_data IS NULL AND photo_content_type IS NULL AND photo_size=0) OR
         (photo_data IS NOT NULL AND photo_content_type IN ('image/jpeg','image/png','image/webp') AND photo_size>0))
);

CREATE INDEX idx_trust_trustees_status_sort
  ON trust_trustees(status, sort_order ASC, full_name_en ASC);
CREATE INDEX idx_trust_trustees_updated
  ON trust_trustees(updated_at DESC);

-- These records mirror names, roles and local photo assets already displayed
-- in the website. No personal biography is invented where none is on record.
INSERT INTO trust_trustees
(id,slug,profile_type,full_name_hi,full_name_en,role_hi,role_en,bio_hi,bio_en,photo_url,photo_data,photo_content_type,photo_size,sort_order,status,approved_by,approved_at,published_at,created_by,updated_by,created_at,updated_at)
VALUES
('TRT-GAJANAND','gajanand-pandey-gaurav','TRUSTEE','गजानंद पांडेय (गौरव)','Gajanand Pandey (Gaurav)','अध्यक्ष','President','','','./assets/img/gajanand.jpg',NULL,NULL,0,10,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-ABHISHEK','abhishek-jaiswal','TRUSTEE','अभिषेक जायसवाल','Abhishek Jaiswal','सचिव','Secretary','','','./assets/img/abhishek.jpg',NULL,NULL,0,20,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-SHIVAM','shivam-chaurasia','TRUSTEE','शिवम् चौरसिया','Shivam Chaurasia','कोषाध्यक्ष','Treasurer','','','./assets/img/shivam.jpg',NULL,NULL,0,30,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-VISHAL','vishal-jaiswal','TRUSTEE','विशाल जायसवाल','Vishal Jaiswal','मीडिया प्रमुख','Media Lead','','','./assets/img/vishal.jpg',NULL,NULL,0,40,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-BABU','babu-yadav','TRUSTEE','बाबू यादव','Babu Yadav','न्यासी','Trustee','','','',NULL,NULL,0,50,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-SEVA-TEAM','aman-rai-gaurav-keshri','SEVA_TEAM','अमन राय व गौरव केशरी','Aman Rai & Gaurav Keshri','सेवा सहयोगी','Seva Volunteers','','','',NULL,NULL,0,60,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z');
