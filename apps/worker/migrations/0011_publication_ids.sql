-- Keep mappings after takedown so the same public reference can be redacted.
CREATE TABLE catalog_public_ids (
  job_id TEXT PRIMARY KEY,
  public_id TEXT NOT NULL UNIQUE
);
INSERT INTO catalog_public_ids SELECT id, 'vaga-' || lower(hex(randomblob(16))) FROM jobs;
CREATE TRIGGER catalog_public_id_insert AFTER INSERT ON jobs
BEGIN
  INSERT INTO catalog_public_ids VALUES (NEW.id, 'vaga-' || lower(hex(randomblob(16))))
  ON CONFLICT(job_id) DO NOTHING;
END;
