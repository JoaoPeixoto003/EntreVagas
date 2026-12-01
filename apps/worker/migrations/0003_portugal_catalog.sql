ALTER TABLE jobs ADD COLUMN match_key TEXT;
ALTER TABLE jobs ADD COLUMN geo_scope TEXT GENERATED ALWAYS AS (
  COALESCE(json_extract(content, '$.geography.scope'),
    CASE WHEN json_extract(content,'$.country')='PT' AND json_extract(content,'$.geographicEligibility')='CONFIRMED'
      THEN 'PORTUGAL_DOMESTIC' ELSE 'UNKNOWN' END)
) VIRTUAL;
ALTER TABLE source_sync_state ADD COLUMN generated_at TEXT;
ALTER TABLE source_sync_state ADD COLUMN snapshot_digest TEXT;
CREATE INDEX jobs_geography_order_idx ON jobs(geo_scope, sort_at DESC, id DESC);
CREATE INDEX jobs_match_key_idx ON jobs(match_key) WHERE match_key IS NOT NULL;

-- Jobicy's old country/location fields came from candidate eligibility, never from a workplace.
UPDATE jobs SET content = json_set(content,
  '$.country', NULL, '$.district', NULL, '$.city', NULL,
  '$.geography', json_object(
    'scope', CASE
      WHEN json_extract(content,'$.geographicEligibility')='CONFIRMED'
        AND (
          instr(',' || replace(lower(json_extract(content,'$.locationLabel')), ' ', '') || ',', ',portugal,') > 0
          OR lower(json_extract(content,'$.locationLabel')) IN ('anywhere','worldwide','global')
        )
        THEN 'INTERNATIONAL_REMOTE_PT_ELIGIBLE'
      WHEN json_extract(content,'$.geographicEligibility')='RESTRICTED'
        THEN 'NOT_ELIGIBLE_IN_PORTUGAL'
      ELSE 'INTERNATIONAL_REMOTE_UNCONFIRMED' END,
    'employerCountry', NULL, 'applicantCountries', NULL,
    'worldwide', json(CASE WHEN lower(json_extract(content,'$.locationLabel')) IN ('anywhere','worldwide','global') THEN 'true' ELSE 'false' END),
    'restrictions', json_extract(content,'$.locationLabel')
  )
)
WHERE id IN (SELECT job_id FROM job_sources WHERE source_id='jobicy');
UPDATE source_sync_state SET feed_index=0, cursor=NULL, cursor_at=NULL WHERE source_id='jobicy';
