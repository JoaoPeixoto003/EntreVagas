CREATE TABLE catalog_removals (
  job_id TEXT PRIMARY KEY,
  removed_at TEXT NOT NULL
);
CREATE TABLE catalog_blocked_refs (
  source_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  canonical_key TEXT NOT NULL,
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX catalog_blocked_refs_url_idx ON catalog_blocked_refs(canonical_key);

CREATE TRIGGER catalog_remove AFTER INSERT ON catalog_removals BEGIN
  INSERT OR IGNORE INTO catalog_blocked_refs
    SELECT source_id, external_id, canonical_key FROM job_sources WHERE job_id=NEW.job_id;
  DELETE FROM jobs WHERE id=NEW.job_id;
END;

-- Guard against a concurrent takedown after the importer checked its input.
CREATE TRIGGER catalog_reject_blocked_reference BEFORE INSERT ON job_sources
WHEN EXISTS (SELECT 1 FROM catalog_removals WHERE job_id=NEW.job_id)
  OR EXISTS (SELECT 1 FROM catalog_blocked_refs
    WHERE (source_id=NEW.source_id AND external_id=NEW.external_id) OR canonical_key=NEW.canonical_key)
BEGIN
  SELECT RAISE(ABORT, 'referência retirada');
END;

CREATE VIEW okemprego_publishable_items AS
SELECT i.* FROM okemprego_stage_items i
WHERE NOT EXISTS (SELECT 1 FROM catalog_removals WHERE job_id=i.id)
  AND NOT EXISTS (SELECT 1 FROM catalog_blocked_refs
    WHERE (source_id='okemprego' AND external_id=i.external_id) OR canonical_key=i.canonical_key);

DROP TRIGGER okemprego_commit;
CREATE TRIGGER okemprego_commit AFTER INSERT ON okemprego_publish BEGIN
  SELECT CASE WHEN (SELECT count(*) FROM okemprego_stage_items WHERE token=NEW.token) <> NEW.expected
    OR (SELECT count(DISTINCT id) FROM okemprego_stage_items WHERE token=NEW.token) <> NEW.expected
    THEN RAISE(ABORT, 'snapshot incompleto') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM source_sync_state WHERE source_id='okemprego' AND generated_at >= NEW.generated_at
  ) THEN RAISE(ABORT, 'snapshot antigo ou repetido') END;

  INSERT INTO source_sync_state (source_id, last_attempt_at, last_successful_at, generated_at, snapshot_digest, state, counts)
  SELECT 'okemprego', NEW.received_at, NEW.received_at, NEW.generated_at, NEW.digest, 'success',
    json_object('fetched',NEW.fetched,'eligible',(SELECT count(*) FROM okemprego_publishable_items WHERE token=NEW.token),'rejected',0,
      'inserted', (SELECT count(*) FROM okemprego_publishable_items i WHERE i.token=NEW.token AND NOT EXISTS (SELECT 1 FROM jobs WHERE id=i.id)),
      'duplicates', NEW.fetched-NEW.expected)
  WHERE 1
  ON CONFLICT(source_id) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,
    last_successful_at=excluded.last_successful_at, generated_at=excluded.generated_at, snapshot_digest=excluded.snapshot_digest,
    state='success', counts=excluded.counts, error=NULL;

  INSERT INTO jobs (id, sort_at, content, match_key, first_seen_at, last_seen_at, last_verified_at, expires_at)
  SELECT id, coalesce(json_extract(content,'$.publishedAt'),NEW.generated_at), content, match_key,
    NEW.received_at, NEW.received_at, NEW.received_at, json_extract(content,'$.expiresAt')
  FROM okemprego_publishable_items WHERE token=NEW.token
  ON CONFLICT(id) DO UPDATE SET content=excluded.content, match_key=excluded.match_key,
    last_seen_at=excluded.last_seen_at, last_verified_at=excluded.last_verified_at, expires_at=excluded.expires_at
  WHERE jobs.content <> excluded.content OR jobs.match_key IS NOT excluded.match_key;

  INSERT INTO job_sources (source_id, external_id, job_id, name, url, canonical_key, status, verified_at, checked_at)
  SELECT 'okemprego', external_id, id, 'OkEmprego', json_extract(content,'$.sourceUrl'), canonical_key,
    'ACTIVE', NEW.received_at, NEW.received_at
  FROM okemprego_publishable_items WHERE token=NEW.token
  ON CONFLICT(source_id,external_id) DO UPDATE SET url=excluded.url, canonical_key=excluded.canonical_key,
    status='ACTIVE', verified_at=excluded.verified_at, checked_at=excluded.checked_at
  WHERE job_sources.status<>'ACTIVE' OR job_sources.url<>excluded.url OR job_sources.canonical_key<>excluded.canonical_key;

  UPDATE job_sources SET status='EXPIRED', verified_at=NEW.received_at, checked_at=NEW.received_at
  WHERE source_id='okemprego' AND status='ACTIVE'
    AND external_id NOT IN (SELECT external_id FROM okemprego_publishable_items WHERE token=NEW.token);
  DELETE FROM okemprego_stage WHERE token=NEW.token;
  DELETE FROM okemprego_publish WHERE token<>NEW.token;
END;
