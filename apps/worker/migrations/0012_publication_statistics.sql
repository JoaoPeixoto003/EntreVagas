-- Each job belongs to one source mask, even when several approved references
-- point to its canonical URL. Store counts only, without listing content.
CREATE VIEW catalog_publication_membership AS
SELECT j.id AS job_id, j.geo_scope AS scope, j.first_seen_at,
  coalesce((
    SELECT sum(DISTINCT CASE ref.source_id WHEN 'okemprego' THEN 1 WHEN 'jobicy' THEN 2 WHEN 'itjobs' THEN 4 END)
    FROM job_sources ref WHERE ref.job_id=j.id AND ref.status='ACTIVE'
      AND ref.source_id IN ('okemprego','jobicy','itjobs')
      AND ref.url=json_extract(j.content,'$.sourceUrl')
  ),0) AS mask
FROM jobs j
WHERE EXISTS (SELECT 1 FROM catalog_public_ids p WHERE p.job_id=j.id);

CREATE TABLE catalog_publication_counts (
  mask INTEGER NOT NULL,
  scope TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  PRIMARY KEY (mask, scope, first_seen_at)
) WITHOUT ROWID;

CREATE INDEX catalog_publication_base_counts
  ON catalog_publication_counts(first_seen_at, quantity) WHERE first_seen_at='';

-- A canonical URL can change independently of the listing content.
CREATE TRIGGER catalog_publication_reference_url AFTER UPDATE OF url ON job_sources
WHEN OLD.url IS NOT NEW.url AND NEW.status='ACTIVE'
BEGIN UPDATE catalog_statistics SET dirty=1 WHERE dirty=0; END;

CREATE TRIGGER publish_publication_counts AFTER UPDATE OF as_of ON catalog_statistics
BEGIN
  INSERT INTO catalog_publication_counts
  WITH listed AS MATERIALIZED (
    SELECT p.* FROM catalog_statistics_eligible e
    CROSS JOIN catalog_publication_membership p
    WHERE p.job_id=e.job_id AND p.mask>0
  ), counts AS (
    SELECT mask, scope, '' AS first_seen_at, count(*) AS quantity
    FROM listed GROUP BY mask, scope
    UNION ALL
    SELECT mask, scope, first_seen_at, count(*)
    FROM listed WHERE mask & 4 <> 0 GROUP BY mask, scope, first_seen_at
    UNION ALL
    SELECT mask, scope, first_seen_at, 0 FROM catalog_publication_counts
  )
  SELECT mask, scope, first_seen_at, sum(quantity)
  FROM counts GROUP BY mask, scope, first_seen_at
  ON CONFLICT DO UPDATE SET quantity=excluded.quantity
    WHERE catalog_publication_counts.quantity<>excluded.quantity;

  DELETE FROM catalog_publication_counts WHERE quantity=0;
END;

UPDATE catalog_statistics SET as_of=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE singleton=1;
