CREATE TABLE catalog_statistics (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  as_of TEXT NOT NULL,
  valid_until TEXT,
  dirty INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
  summary TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(summary))
);
CREATE TABLE catalog_statistics_companies (
  company TEXT PRIMARY KEY,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

INSERT INTO catalog_statistics (singleton, as_of) VALUES (1, '');

-- A direct database mutation invalidates the aggregate. Normal publishers
-- refresh it in the same transaction. Verification-only timestamps do not
-- affect eligibility, counts, or group membership.
CREATE TRIGGER catalog_stats_job_insert AFTER INSERT ON jobs
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;
CREATE TRIGGER catalog_stats_job_update AFTER UPDATE OF content, expires_at ON jobs
WHEN OLD.content IS NOT NEW.content OR OLD.expires_at IS NOT NEW.expires_at
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;
CREATE TRIGGER catalog_stats_job_delete AFTER DELETE ON jobs
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;
CREATE TRIGGER catalog_stats_reference_insert AFTER INSERT ON job_sources
WHEN NEW.status='ACTIVE'
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;
CREATE TRIGGER catalog_stats_reference_update AFTER UPDATE OF status, job_id ON job_sources
WHEN OLD.status IS NOT NEW.status OR OLD.job_id IS NOT NEW.job_id
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;
CREATE TRIGGER catalog_stats_reference_delete AFTER DELETE ON job_sources
WHEN OLD.status='ACTIVE'
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;

CREATE VIEW catalog_statistics_eligible AS
SELECT j.geo_scope AS scope,
  json_extract(j.content,'$.district') AS district,
  json_extract(j.content,'$.category') AS category,
  json_extract(j.content,'$.sector') AS sector,
  json_extract(j.content,'$.workModel') AS model,
  lower(trim(json_extract(j.content,'$.companyName'))) AS company
FROM jobs j CROSS JOIN catalog_statistics stats
WHERE stats.singleton=1
  AND j.geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE')
  AND (j.expires_at IS NULL OR j.expires_at > stats.as_of)
  AND EXISTS (SELECT 1 FROM job_sources s WHERE s.job_id=j.id AND s.status='ACTIVE')
  AND (j.id NOT GLOB 'remoteok--*' OR NOT EXISTS (
    SELECT 1 FROM jobs preferred
    WHERE preferred.remote_match_key=j.remote_match_key AND preferred.id NOT GLOB 'remoteok--*'
      AND (preferred.expires_at IS NULL OR preferred.expires_at > stats.as_of)
      AND EXISTS (SELECT 1 FROM job_sources s WHERE s.job_id=preferred.id AND s.status='ACTIVE')
  ));

CREATE TRIGGER publish_catalog_statistics AFTER UPDATE OF as_of ON catalog_statistics
BEGIN
  DELETE FROM catalog_statistics_companies
  WHERE company NOT IN (SELECT company FROM catalog_statistics_eligible WHERE company IS NOT NULL);

  INSERT INTO catalog_statistics_companies (company, quantity)
  SELECT company, count(*) FROM catalog_statistics_eligible WHERE company IS NOT NULL GROUP BY company
  ON CONFLICT(company) DO UPDATE SET quantity=excluded.quantity
  WHERE catalog_statistics_companies.quantity<>excluded.quantity;

  UPDATE catalog_statistics
  SET dirty=0,
    valid_until=(SELECT min(expires_at) FROM jobs WHERE expires_at > NEW.as_of),
    summary=(
      WITH listed AS MATERIALIZED (SELECT * FROM catalog_statistics_eligible)
      SELECT json_object(
        'active', count(*),
        'eligible', count(*),
        'domestic', count(CASE WHEN scope='PORTUGAL_DOMESTIC' THEN 1 END),
        'international', count(CASE WHEN scope='INTERNATIONAL_REMOTE_PT_ELIGIBLE' THEN 1 END),
        'onsite', count(CASE WHEN scope='PORTUGAL_DOMESTIC' AND model='Presencial' THEN 1 END),
        'hybrid', count(CASE WHEN scope='PORTUGAL_DOMESTIC' AND model='Híbrido' THEN 1 END),
        'domesticRemote', count(CASE WHEN scope='PORTUGAL_DOMESTIC' AND model='Remoto' THEN 1 END),
        'publicSector', count(CASE WHEN sector='Público' THEN 1 END),
        'privateSector', count(CASE WHEN sector='Privado' THEN 1 END),
        'companies', (SELECT count(*) FROM catalog_statistics_companies),
        'districts', (SELECT json_group_object(district, quantity) FROM (
          SELECT district, count(*) AS quantity FROM listed
          WHERE scope='PORTUGAL_DOMESTIC' AND district IS NOT NULL GROUP BY district
        )),
        'categories', (SELECT json_group_object(category, quantity) FROM (
          SELECT category, count(*) AS quantity FROM listed
          WHERE category IS NOT NULL GROUP BY category
        ))
      ) FROM listed
    )
  WHERE singleton=1;
END;

UPDATE catalog_statistics SET as_of=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE singleton=1;
