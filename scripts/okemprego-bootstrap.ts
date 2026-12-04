/** Materialize an initial snapshot while the OkEmprego source is disabled. */
export function bootstrapSnapshotSql(
  token: string,
  generatedAt: string,
  from: number,
  to: number,
) {
  if (
    !/^[a-f0-9-]{36}$/.test(token) ||
    !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(generatedAt)
  )
    throw Error("Identificação de snapshot inválida");
  const items = `
    SELECT json_extract(row.value,'$[0]') AS id,
      json_extract(row.value,'$[1]') AS external_id,
      json_extract(row.value,'$[2]') AS canonical_key,
      json_extract(row.value,'$[3]') AS content,
      json_extract(row.value,'$[4]') AS match_key, stage.staged_at
    FROM okemprego_stage stage, json_each(stage.payload) row
    WHERE stage.token='${token}' AND stage.batch>=${from} AND stage.batch<${to}
      AND NOT EXISTS (
        SELECT 1 FROM source_sync_state
        WHERE source_id='okemprego' AND generated_at IS NOT NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM catalog_removals WHERE job_id=json_extract(row.value,'$[0]')
      )
      AND NOT EXISTS (
        SELECT 1 FROM catalog_blocked_refs
        WHERE (source_id='okemprego' AND external_id=json_extract(row.value,'$[1]'))
          OR canonical_key=json_extract(row.value,'$[2]')
      )`;
  return `
    INSERT INTO jobs (id,sort_at,content,match_key,first_seen_at,last_seen_at,last_verified_at,expires_at)
    SELECT id,coalesce(json_extract(content,'$.publishedAt'),'${generatedAt}'),content,match_key,
      staged_at,staged_at,staged_at,json_extract(content,'$.expiresAt')
    FROM (${items}) WHERE 1
    ON CONFLICT(id) DO NOTHING;
    INSERT INTO job_sources (source_id,external_id,job_id,name,url,canonical_key,status,verified_at,checked_at)
    SELECT 'okemprego',external_id,id,'OkEmprego',json_extract(content,'$.sourceUrl'),canonical_key,
      'ACTIVE',staged_at,staged_at
    FROM (${items}) WHERE 1
    ON CONFLICT(source_id,external_id) DO NOTHING;`;
}
