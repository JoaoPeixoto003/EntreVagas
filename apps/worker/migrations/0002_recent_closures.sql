CREATE INDEX jobs_expiry_idx ON jobs(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX job_sources_closed_idx ON job_sources(verified_at DESC) WHERE status = 'EXPIRED';
