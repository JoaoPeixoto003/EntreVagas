import type { CatalogStats, Job } from "@entrevagas/shared";

type Statistics = CatalogStats & { eligible: number };
type Snapshot = { summary: string; valid_until: string | null };
type Adjustment = {
  scope: string;
  district: string | null;
  category: string | null;
  sector: string | null;
  model: string | null;
  company: string | null;
  company_quantity: number;
  quantity: number;
};

export const publishCatalogStatisticsSql = `
  UPDATE catalog_statistics SET as_of=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE singleton=1 AND (dirty=1 OR valid_until<=strftime('%Y-%m-%dT%H:%M:%fZ','now'))
`;

const snapshotSql =
  "SELECT summary, valid_until FROM catalog_statistics WHERE singleton=1 AND dirty=0";

function eligibleAt(at: string) {
  return `(
    j.geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE')
    AND (j.expires_at IS NULL OR j.expires_at > ${at})
    AND EXISTS (SELECT 1 FROM job_sources s WHERE s.job_id=j.id AND s.status='ACTIVE')
    AND (j.id NOT GLOB 'remoteok--*' OR NOT EXISTS (
      SELECT 1 FROM jobs p WHERE p.remote_match_key=j.remote_match_key AND p.id NOT GLOB 'remoteok--*'
      AND (p.expires_at IS NULL OR p.expires_at > ${at})
      AND EXISTS (SELECT 1 FROM job_sources s WHERE s.job_id=p.id AND s.status='ACTIVE')
    ))
  )`;
}

const expiryCtes = `
  WITH clock AS (SELECT as_of, valid_until, ? AS now FROM catalog_statistics
    WHERE singleton=1 AND dirty=0),
  expired AS MATERIALIZED (
    SELECT j.id,j.remote_match_key FROM clock CROSS JOIN jobs j
    WHERE clock.valid_until <= clock.now AND j.expires_at > clock.as_of AND j.expires_at <= clock.now
  ), affected AS (
    SELECT id FROM expired
    UNION
    SELECT j.id FROM expired CROSS JOIN jobs j
    WHERE j.remote_match_key=expired.remote_match_key AND j.id GLOB 'remoteok--*'
  )
`;

const adjustmentsSql = `
  ${expiryCtes}, adjusted AS (
    SELECT j.geo_scope AS scope,
      json_extract(j.content,'$.district') AS district,
      json_extract(j.content,'$.category') AS category,
      json_extract(j.content,'$.sector') AS sector,
      json_extract(j.content,'$.workModel') AS model,
      lower(trim(json_extract(j.content,'$.companyName'))) AS company,
      ${eligibleAt("clock.now")} - ${eligibleAt("clock.as_of")} AS quantity
    FROM affected JOIN jobs j ON j.id=affected.id CROSS JOIN clock
    UNION ALL
    SELECT 'PORTUGAL_DOMESTIC', json_extract(value,'$[0]'), json_extract(value,'$[1]'),
      json_extract(value,'$[2]'), json_extract(value,'$[3]'),
      lower(trim(json_extract(value,'$[4]'))), 1 FROM json_each(?)
  )
  SELECT a.*, coalesce(c.quantity,0) AS company_quantity
  FROM adjusted a LEFT JOIN catalog_statistics_companies c ON c.company=a.company
  WHERE a.quantity<>0
`;

function applyAdjustments(summary: Statistics, changes: Adjustment[]) {
  const companies = new Map<string, { before: number; delta: number }>();
  const updateGroup = (
    group: Record<string, number>,
    key: string,
    delta: number,
  ) => {
    const quantity = (Object.hasOwn(group, key) ? group[key] : 0) + delta;
    if (quantity)
      Object.defineProperty(group, key, {
        value: quantity,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    else delete group[key];
  };
  for (const change of changes) {
    const delta = change.quantity;
    summary.active += delta;
    summary.eligible += delta;
    if (change.scope === "PORTUGAL_DOMESTIC") {
      summary.domestic += delta;
      if (change.model === "Presencial") summary.onsite += delta;
      if (change.model === "Híbrido") summary.hybrid += delta;
      if (change.model === "Remoto") summary.domesticRemote += delta;
      if (change.district)
        updateGroup(summary.districts, change.district, delta);
    } else {
      summary.international += delta;
    }
    if (change.sector === "Público") summary.publicSector += delta;
    if (change.sector === "Privado") summary.privateSector += delta;
    if (change.category)
      updateGroup(summary.categories, change.category, delta);
    if (change.company !== null) {
      const row = companies.get(change.company);
      if (row) row.delta += delta;
      else
        companies.set(change.company, {
          before: change.company_quantity,
          delta,
        });
    }
  }
  for (const { before, delta } of companies.values())
    summary.companies += Number(before + delta > 0) - Number(before > 0);
  return summary;
}

export async function readCatalogStatistics(
  db: D1Database,
  now: string,
  temporary: Job[] = [],
) {
  const currentTemporary = temporary.filter(
    (job) =>
      (!job.temporaryUntil || job.temporaryUntil > now) &&
      (!job.expiresAt || job.expiresAt > now),
  );
  const statement = () => db.prepare(snapshotSql);
  const snapshot = await statement().first<Snapshot>();
  if (!snapshot) throw new Error("Estatísticas do catálogo por publicar");
  if (
    !currentTemporary.length &&
    (!snapshot.valid_until || snapshot.valid_until > now)
  )
    return JSON.parse(snapshot.summary) as Statistics;

  // Keep the summary, company membership and expiry deltas on one D1 snapshot.
  // Temporary listings are supplied as request parameters and never written.
  const [fresh, changes] = await db.batch<Snapshot | Adjustment>([
    statement(),
    db
      .prepare(adjustmentsSql)
      .bind(
        now,
        JSON.stringify(
          currentTemporary.map((job) => [
            job.district,
            job.category,
            job.sector,
            job.workModel,
            job.companyName,
          ]),
        ),
      ),
  ]);
  const latest = fresh.results[0] as Snapshot | undefined;
  if (!latest) throw new Error("Estatísticas do catálogo por publicar");
  return applyAdjustments(
    JSON.parse(latest.summary) as Statistics,
    changes.results as Adjustment[],
  );
}

export async function readSourceCounts(db: D1Database, now: string) {
  const snapshot = await db
    .prepare(
      `
      ${expiryCtes}, deltas AS (
        SELECT source_id, sum(quantity) AS quantity FROM (
          SELECT DISTINCT s.source_id, j.id,
            ${eligibleAt("clock.now")} - ${eligibleAt("clock.as_of")} AS quantity
          FROM affected CROSS JOIN jobs j CROSS JOIN clock CROSS JOIN job_sources s
          WHERE j.id=affected.id AND s.job_id=j.id AND s.status='ACTIVE'
            AND s.source_id<>'bonsempregos'
        ) GROUP BY source_id
      )
      SELECT (
        SELECT json_group_object(source_id, quantity) FROM (
          SELECT source_id, sum(quantity) AS quantity FROM (
            SELECT source_id, quantity FROM catalog_source_counts
            UNION ALL
            SELECT source_id, quantity FROM deltas
          ) GROUP BY source_id HAVING sum(quantity)>0
        )
      ) AS counts FROM clock
    `,
    )
    .bind(now)
    .first<{ counts: string }>();
  if (!snapshot) throw new Error("Estatísticas das fontes por publicar");
  return new Map(
    Object.entries(JSON.parse(snapshot.counts) as Record<string, number>),
  );
}

export async function readPublicationTotals(
  db: D1Database,
  now: string,
  sources: string[],
  itjobsCutoff: string | null,
) {
  const sourcesMask =
    Number(sources.includes("okemprego")) +
    2 * Number(sources.includes("jobicy"));
  const cutoff = sources.includes("itjobs") ? itjobsCutoff : null;
  if (!sourcesMask && !cutoff)
    return { active: 0, domestic: 0, validUntil: null };

  // Read aggregate cohorts and only the expiry changes since publication.
  // If a stale snapshot requires more work, leave the count unknown until
  // synchronization refreshes it. Never fall back to a catalogue scan.
  const row = await db
    .prepare(
      `
      WITH clock AS (
        SELECT as_of, valid_until, ? AS now, ? AS sources, ? AS cutoff
        FROM catalog_statistics WHERE singleton=1 AND dirty=0
      ), base AS MATERIALIZED (
        SELECT c.scope, c.quantity, NULL AS first_seen_at
        FROM clock CROSS JOIN catalog_publication_counts c
        WHERE c.first_seen_at='' AND c.mask & clock.sources <> 0
        UNION ALL
        SELECT c.scope, c.quantity, c.first_seen_at
        FROM clock
        CROSS JOIN json_each('[4,5,6,7]') masks
        CROSS JOIN json_each('["PORTUGAL_DOMESTIC","INTERNATIONAL_REMOTE_PT_ELIGIBLE"]') scopes
        CROSS JOIN catalog_publication_counts c
        WHERE c.mask=masks.value AND c.scope=scopes.value
          AND clock.cutoff IS NOT NULL
          AND c.mask & clock.sources = 0 AND c.first_seen_at > clock.cutoff
        LIMIT 129
      ), expired AS MATERIALIZED (
        SELECT j.id,j.remote_match_key FROM clock CROSS JOIN jobs j
        WHERE clock.valid_until <= clock.now AND j.expires_at > clock.as_of AND j.expires_at <= clock.now
        LIMIT 129
      ), affected AS MATERIALIZED (
        SELECT id FROM expired
        UNION ALL
        SELECT j.id FROM expired CROSS JOIN jobs j
        WHERE j.remote_match_key=expired.remote_match_key AND j.id GLOB 'remoteok--*'
        LIMIT 129
      ), adjusted AS (
        SELECT p.scope, ${eligibleAt("clock.now")} - ${eligibleAt("clock.as_of")} AS quantity
        FROM (SELECT DISTINCT id FROM affected) a
        CROSS JOIN jobs j CROSS JOIN catalog_publication_membership p CROSS JOIN clock
        WHERE j.id=a.id AND p.job_id=j.id AND
          (p.mask & clock.sources <> 0 OR (p.mask & 4 <> 0 AND p.first_seen_at > clock.cutoff))
      )
      SELECT coalesce(sum(quantity),0) AS active,
        coalesce(sum(CASE WHEN scope='PORTUGAL_DOMESTIC' THEN quantity ELSE 0 END),0) AS domestic,
        min(first_seen_at) AS first_itjobs,
        (SELECT expires_at FROM jobs WHERE expires_at > ? ORDER BY expires_at LIMIT 1) AS next_expiry
      FROM (SELECT * FROM base UNION ALL SELECT scope, quantity, NULL FROM adjusted)
      HAVING EXISTS (SELECT 1 FROM clock)
        AND (SELECT count(*) FROM base) < 129 AND (SELECT count(*) FROM expired) < 129
        AND (SELECT count(*) FROM affected) < 129
    `,
    )
    .bind(now, sourcesMask, cutoff, now)
    .first<{
      active: number;
      domestic: number;
      first_itjobs: string | null;
      next_expiry: string | null;
    }>();
  if (!row) return null;
  const { active, domestic, first_itjobs, next_expiry } = row;
  let validUntil = next_expiry;
  if (cutoff && first_itjobs) {
    const aged = new Date(
      Date.parse(first_itjobs) + Date.parse(now) - Date.parse(cutoff),
    ).toISOString();
    if (!validUntil || aged < validUntil) validUntil = aged;
  }
  return { active, domestic, validUntil };
}
