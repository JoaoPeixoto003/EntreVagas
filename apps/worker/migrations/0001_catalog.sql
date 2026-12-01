CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  sort_at TEXT NOT NULL,
  content TEXT NOT NULL CHECK (json_valid(content)),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  expires_at TEXT
);
CREATE INDEX jobs_order_idx ON jobs(sort_at DESC, id DESC);
CREATE INDEX jobs_seen_idx ON jobs(last_seen_at);

CREATE TABLE job_sources (
  source_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  canonical_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED')),
  verified_at TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX job_sources_job_idx ON job_sources(job_id, status);
CREATE INDEX job_sources_canonical_idx ON job_sources(canonical_key);
CREATE INDEX job_sources_status_idx ON job_sources(source_id, status, checked_at);

CREATE TABLE source_sync_state (
  source_id TEXT PRIMARY KEY,
  last_attempt_at TEXT,
  last_successful_at TEXT,
  next_attempt_at TEXT,
  run_token TEXT,
  feed_index INTEGER NOT NULL DEFAULT 0,
  cursor TEXT,
  cursor_at TEXT,
  state TEXT NOT NULL DEFAULT 'never' CHECK (state IN ('never', 'running', 'success', 'partial', 'failed')),
  counts TEXT CHECK (counts IS NULL OR json_valid(counts)),
  error TEXT
);

CREATE TABLE sync_runs (
  run_token TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_sync_state(source_id),
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  result TEXT NOT NULL
);
CREATE INDEX sync_runs_finished_idx ON sync_runs(finished_at);
