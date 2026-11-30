-- Upgrade Trustee directory safely and import the six current public profile cards.
-- Existing Trust table/records are preserved. Adds photo BLOB fields and profile slugs.
-- D1 maximum row/BLOB size is 2,000,000 bytes; application stores <=1,850,000 bytes.

ALTER TABLE trust_trustees ADD COLUMN slug TEXT NOT NULL DEFAULT '';
ALTER TABLE trust_trustees ADD COLUMN profile_type TEXT NOT NULL DEFAULT 'TRUSTEE';
ALTER TABLE trust_trustees ADD COLUMN photo_data BLOB;
ALTER TABLE trust_trustees ADD COLUMN photo_content_type TEXT;
ALTER TABLE trust_trustees ADD COLUMN photo_size INTEGER NOT NULL DEFAULT 0;

UPDATE trust_trustees
SET slug='legacy-' || lower(replace(replace(id,'_','-'),' ','-'))
WHERE slug='';

UPDATE trust_trustees
SET approved_by='EXISTING_PUBLIC_SITE',
    approved_at=COALESCE(approved_at,'2026-12-01T00:00:00.000Z'),
    published_at=COALESCE(published_at,'2026-12-01T00:00:00.000Z')
WHERE status='PUBLISHED' AND (approved_by='' OR approved_at IS NULL);

INSERT OR IGNORE INTO trust_trustees
(id,slug,profile_type,full_name_hi,full_name_en,role_hi,role_en,bio_hi,bio_en,photo_url,photo_data,photo_content_type,photo_size,sort_order,status,approved_by,approved_at,published_at,created_by,updated_by,created_at,updated_at)
VALUES
('TRT-GAJANAND','gajanand-pandey-gaurav','TRUSTEE','गजानंद पांडेय (गौरव)','Gajanand Pandey (Gaurav)','अध्यक्ष','President','','','./assets/img/gajanand.jpg',NULL,NULL,0,10,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-ABHISHEK','abhishek-jaiswal','TRUSTEE','अभिषेक जायसवाल','Abhishek Jaiswal','सचिव','Secretary','','','./assets/img/abhishek.jpg',NULL,NULL,0,20,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-SHIVAM','shivam-chaurasia','TRUSTEE','शिवम् चौरसिया','Shivam Chaurasia','कोषाध्यक्ष','Treasurer','','','./assets/img/shivam.jpg',NULL,NULL,0,30,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-VISHAL','vishal-jaiswal','TRUSTEE','विशाल जायसवाल','Vishal Jaiswal','मीडिया प्रमुख','Media Lead','','','./assets/img/vishal.jpg',NULL,NULL,0,40,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-BABU','babu-yadav','TRUSTEE','बाबू यादव','Babu Yadav','न्यासी','Trustee','','','',NULL,NULL,0,50,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z'),
('TRT-SEVA-TEAM','aman-rai-gaurav-keshri','SEVA_TEAM','अमन राय व गौरव केशरी','Aman Rai & Gaurav Keshri','सेवा सहयोगी','Seva Volunteers','','','',NULL,NULL,0,60,'PUBLISHED','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z','EXISTING_SITE','EXISTING_SITE','2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z');

CREATE UNIQUE INDEX idx_trust_trustees_slug ON trust_trustees(slug);
