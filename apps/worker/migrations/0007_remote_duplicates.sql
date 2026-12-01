ALTER TABLE jobs ADD COLUMN remote_match_key TEXT GENERATED ALWAYS AS (
  CASE WHEN geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE')
    AND json_extract(content,'$.workModel')='Remoto'
    AND json_extract(content,'$.publishedAt') IS NOT NULL
  THEN json_array(
    lower(trim(json_extract(content,'$.title'))),
    lower(trim(json_extract(content,'$.companyName'))),
    substr(json_extract(content,'$.publishedAt'),1,10)
  ) END
) VIRTUAL;

CREATE INDEX jobs_remote_match_idx ON jobs(remote_match_key) WHERE remote_match_key IS NOT NULL;
