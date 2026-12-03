CREATE TABLE catalog_source_counts (
  source_id TEXT PRIMARY KEY,
  quantity INTEGER NOT NULL CHECK (quantity >= 0)
) WITHOUT ROWID;

CREATE TABLE catalog_source_memberships (
  job_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  PRIMARY KEY (job_id, source_id)
) WITHOUT ROWID;

CREATE TABLE catalog_source_changes (job_id TEXT PRIMARY KEY) WITHOUT ROWID;

CREATE TRIGGER catalog_source_count_insert AFTER INSERT ON catalog_source_memberships
BEGIN
  INSERT INTO catalog_source_counts VALUES (NEW.source_id, 1)
  ON CONFLICT(source_id) DO UPDATE SET quantity=quantity+1;
END;

CREATE TRIGGER catalog_source_count_delete AFTER DELETE ON catalog_source_memberships
BEGIN
  UPDATE catalog_source_counts SET quantity=quantity-1 WHERE source_id=OLD.source_id;
END;

-- Only fields that change source membership or the preferred remote listing matter.
CREATE TRIGGER catalog_source_job_update AFTER UPDATE OF content, expires_at ON jobs
WHEN OLD.geo_scope IS NOT NEW.geo_scope OR OLD.expires_at IS NOT NEW.expires_at
  OR OLD.remote_match_key IS NOT NEW.remote_match_key
BEGIN
  INSERT INTO catalog_source_changes VALUES (NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_source_changes
  SELECT id FROM jobs WHERE remote_match_key IN (OLD.remote_match_key, NEW.remote_match_key)
    AND id GLOB 'remoteok--*'
  ON CONFLICT DO NOTHING;
END;

CREATE TRIGGER catalog_source_job_delete AFTER DELETE ON jobs
BEGIN
  INSERT INTO catalog_source_changes VALUES (OLD.id) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_source_changes
  SELECT id FROM jobs WHERE remote_match_key=OLD.remote_match_key AND id GLOB 'remoteok--*'
  ON CONFLICT DO NOTHING;
END;

CREATE TRIGGER catalog_source_reference_insert AFTER INSERT ON job_sources
WHEN NEW.status='ACTIVE' AND NEW.source_id<>'bonsempregos'
BEGIN
  INSERT INTO catalog_source_changes VALUES (NEW.job_id) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_source_changes
  SELECT id FROM jobs WHERE id GLOB 'remoteok--*'
    AND remote_match_key=(SELECT remote_match_key FROM jobs WHERE id=NEW.job_id)
  ON CONFLICT DO NOTHING;
END;

CREATE TRIGGER catalog_source_reference_delete AFTER DELETE ON job_sources
WHEN OLD.status='ACTIVE' AND OLD.source_id<>'bonsempregos'
BEGIN
  INSERT INTO catalog_source_changes VALUES (OLD.job_id) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_source_changes
  SELECT id FROM jobs WHERE id GLOB 'remoteok--*'
    AND remote_match_key=(SELECT remote_match_key FROM jobs WHERE id=OLD.job_id)
  ON CONFLICT DO NOTHING;
END;

CREATE TRIGGER catalog_source_reference_update AFTER UPDATE OF status, job_id, source_id ON job_sources
WHEN (OLD.status IS NOT NEW.status OR OLD.job_id IS NOT NEW.job_id OR OLD.source_id IS NOT NEW.source_id)
  AND ((OLD.status='ACTIVE' AND OLD.source_id<>'bonsempregos')
    OR (NEW.status='ACTIVE' AND NEW.source_id<>'bonsempregos'))
BEGIN
  UPDATE catalog_statistics SET dirty=1 WHERE dirty=0 AND OLD.source_id IS NOT NEW.source_id;
  INSERT INTO catalog_source_changes VALUES (OLD.job_id), (NEW.job_id) ON CONFLICT DO NOTHING;
  INSERT INTO catalog_source_changes
  SELECT id FROM jobs WHERE id GLOB 'remoteok--*'
    AND remote_match_key IN (SELECT remote_match_key FROM jobs WHERE id IN (OLD.job_id, NEW.job_id))
  ON CONFLICT DO NOTHING;
END;

-- Share the catalog's publication time and eligibility rules.
DROP VIEW catalog_statistics_eligible;
CREATE VIEW catalog_statistics_eligible AS
SELECT j.id AS job_id, j.geo_scope AS scope,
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

INSERT INTO catalog_source_memberships
SELECT DISTINCT e.job_id, s.source_id
FROM catalog_statistics_eligible e JOIN job_sources s ON s.job_id=e.job_id
WHERE s.status='ACTIVE' AND s.source_id<>'bonsempregos';

CREATE TRIGGER publish_catalog_sources AFTER UPDATE OF as_of ON catalog_statistics
BEGIN
  INSERT INTO catalog_source_changes
  SELECT id FROM jobs WHERE expires_at > min(OLD.as_of, NEW.as_of)
    AND expires_at <= max(OLD.as_of, NEW.as_of)
  UNION
  SELECT r.id FROM jobs expired CROSS JOIN jobs r
  WHERE expired.expires_at > min(OLD.as_of, NEW.as_of) AND expired.expires_at <= max(OLD.as_of, NEW.as_of)
    AND r.remote_match_key=expired.remote_match_key AND r.id GLOB 'remoteok--*'
  ON CONFLICT DO NOTHING;

  DELETE FROM catalog_source_memberships
  WHERE job_id IN (SELECT job_id FROM catalog_source_changes)
    AND NOT EXISTS (
      SELECT 1 FROM catalog_statistics_eligible e
      CROSS JOIN job_sources s
      WHERE e.job_id=catalog_source_memberships.job_id AND s.job_id=e.job_id
        AND s.status='ACTIVE' AND s.source_id=catalog_source_memberships.source_id
    );

  INSERT INTO catalog_source_memberships
  SELECT DISTINCT e.job_id, s.source_id
  FROM catalog_source_changes q CROSS JOIN catalog_statistics_eligible e CROSS JOIN job_sources s
  WHERE e.job_id=q.job_id AND s.job_id=e.job_id AND s.status='ACTIVE' AND s.source_id<>'bonsempregos'
  ON CONFLICT DO NOTHING;

  DELETE FROM catalog_source_changes;
END;
