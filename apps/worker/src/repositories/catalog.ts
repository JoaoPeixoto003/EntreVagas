import type {
  CatalogStats,
  Counts,
  Job,
  JobContent,
  JobReference,
} from "@entrevagas/shared";
import {
  canonicalKey,
  comparableJobKey,
  stableId,
} from "../deduplication/identity";
import type { SourcePage } from "../sources/contracts";
import { publishCatalogStatisticsSql } from "./catalog-statistics";

type CatalogRow = {
  id: string;
  sort_at: string;
  geo_scope: string;
  content: string;
  first_seen_at: string;
  last_seen_at: string;
  last_verified_at: string;
  refs: string;
  expired: number;
};
export type Cursor = {
  at: string;
  id: string;
  scope?: "PORTUGAL_DOMESTIC" | "INTERNATIONAL_REMOTE_PT_ELIGIBLE";
};
type Known = {
  source_id: string;
  external_id: string;
  canonical_key: string;
  job_id: string;
};

// A cross-source duplicate needs title, company, publication day and remote scope.
function remoteDuplicateKey(content: JobContent) {
  if (
    !content.publishedAt ||
    content.geography?.scope !== "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
  )
    return null;
  const asciiLower = (value: string) =>
    value.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
  return JSON.stringify([
    asciiLower(content.title),
    asciiLower(content.companyName),
    content.publishedAt.slice(0, 10),
  ]);
}

async function remoteDuplicates(db: D1Database, page: SourcePage, now: string) {
  const keys = [
    ...new Set(
      page.jobs
        .map(({ content }) => remoteDuplicateKey(content))
        .filter(Boolean),
    ),
  ];
  if (!keys.length)
    return new Map<string, { id: string; fromRemoteOk: boolean }>();
  const { results } = await db
    .prepare(
      `
    SELECT j.id, j.remote_match_key AS match, j.id GLOB 'remoteok--*' AS is_remoteok
    FROM jobs j WHERE j.remote_match_key IN (SELECT value FROM json_each(?))
      AND (j.expires_at IS NULL OR j.expires_at > ?)
      AND EXISTS (SELECT 1 FROM job_sources WHERE job_id=j.id AND status='ACTIVE')
    ORDER BY is_remoteok DESC, j.id
  `,
    )
    .bind(JSON.stringify(keys), now)
    .all<{ id: string; match: string; is_remoteok: number }>();
  return new Map(
    results.map((row) => [
      row.match,
      { id: row.id, fromRemoteOk: !!row.is_remoteok },
    ]),
  );
}

export async function persistPage(
  db: D1Database,
  page: SourcePage,
  now: string,
): Promise<Counts> {
  const counts: Counts = {
    fetched: page.fetched,
    rejected: page.rejected,
    eligible: 0,
    inserted: 0,
    duplicates: 0,
  };
  if (!page.jobs.length) return counts;
  const keys = page.jobs.map((job) => canonicalKey(job.reference.url));
  const sourceId = page.jobs[0].reference.sourceId;
  const { results } = await db
    .prepare(
      `
    SELECT source_id, external_id, canonical_key, job_id FROM job_sources
    WHERE (source_id = ? AND external_id IN (SELECT value FROM json_each(?)))
    OR canonical_key IN (SELECT value FROM json_each(?)) ORDER BY job_id
  `,
    )
    .bind(
      sourceId,
      JSON.stringify(page.jobs.map((job) => job.reference.externalId)),
      JSON.stringify(keys),
    )
    .all<Known>();
  const { results: blocked } = await db
    .prepare(
      `
    SELECT source_id, external_id, canonical_key FROM catalog_blocked_refs
    WHERE (source_id = ? AND external_id IN (SELECT value FROM json_each(?)))
      OR canonical_key IN (SELECT value FROM json_each(?))
    UNION ALL SELECT '', job_id, '' FROM catalog_removals WHERE job_id IN (SELECT value FROM json_each(?))
  `,
    )
    .bind(
      sourceId,
      JSON.stringify(page.jobs.map(({ reference }) => reference.externalId)),
      JSON.stringify(keys),
      JSON.stringify(page.jobs.map(({ reference }) => stableId(reference))),
    )
    .all<{ source_id: string; external_id: string; canonical_key: string }>();
  const blockedURLs = new Set(
    blocked.map(({ canonical_key }) => canonical_key),
  );
  const blockedIds = new Set(
    blocked
      .filter((row) => row.source_id === sourceId || !row.source_id)
      .map(({ external_id }) => external_id),
  );
  const sources = new Map(
    results.map((row) => [`${row.source_id}:${row.external_id}`, row.job_id]),
  );
  const urls = new Map(results.map((row) => [row.canonical_key, row.job_id]));
  const equivalents =
    sourceId === "remoteok" ? await remoteDuplicates(db, page, now) : null;
  const statements: D1PreparedStatement[] = [];
  for (const [index, job] of page.jobs.entries()) {
    const { reference, content } = job;
    const key = keys[index];
    if (
      blockedURLs.has(key) ||
      blockedIds.has(reference.externalId) ||
      blockedIds.has(stableId(reference))
    )
      continue;
    const identity = `${reference.sourceId}:${reference.externalId}`;
    const knownId = sources.get(identity) ?? urls.get(key);
    const remoteKey = equivalents ? remoteDuplicateKey(content) : null;
    const equivalent = remoteKey ? equivalents?.get(remoteKey) : undefined;
    if (
      sourceId === "remoteok" &&
      equivalent &&
      (!equivalent.fromRemoteOk || equivalent.id !== knownId)
    ) {
      counts.duplicates++;
      counts.eligible++;
      continue;
    }
    const existing = knownId;
    const id = existing ?? stableId(reference);
    if (remoteKey) equivalents?.set(remoteKey, { id, fromRemoteOk: true });
    sources.set(identity, id);
    urls.set(key, id);
    if (existing) counts.duplicates++;
    else counts.inserted++;
    if (content.geographicEligibility === "CONFIRMED") counts.eligible++;
    statements.push(
      db
        .prepare(
          `
      INSERT INTO jobs (id, sort_at, content, first_seen_at, last_seen_at, last_verified_at, expires_at, match_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET content = excluded.content, last_seen_at = excluded.last_seen_at,
        last_verified_at = excluded.last_verified_at, expires_at = excluded.expires_at, match_key = excluded.match_key
      WHERE jobs.content <> excluded.content OR jobs.match_key IS NOT excluded.match_key
    `,
        )
        .bind(
          id,
          content.publishedAt ?? now,
          JSON.stringify(content),
          now,
          now,
          now,
          content.expiresAt,
          comparableJobKey(content),
        ),
    );
    statements.push(
      db
        .prepare(
          `
      INSERT INTO job_sources (source_id, external_id, job_id, name, url, canonical_key, status, verified_at, checked_at)
      VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
      ON CONFLICT (source_id, external_id) DO UPDATE SET
        name = excluded.name, url = excluded.url, canonical_key = excluded.canonical_key,
        status = 'ACTIVE', verified_at = excluded.verified_at, checked_at = excluded.checked_at
      WHERE job_sources.status<>'ACTIVE' OR job_sources.url<>excluded.url
    `,
        )
        .bind(
          reference.sourceId,
          reference.externalId,
          id,
          reference.sourceName,
          reference.url,
          key,
          now,
          now,
        ),
    );
  }
  if (statements.length)
    await db.batch([...statements, db.prepare(publishCatalogStatisticsSql)]);
  return counts;
}

export async function verificationIds(
  db: D1Database,
  source: string,
  cutoff: string,
  limit = 30,
) {
  const { results } = await db
    .prepare(
      `
    SELECT external_id FROM job_sources WHERE source_id = ? AND status = 'ACTIVE' AND checked_at < ?
    ORDER BY checked_at, external_id LIMIT ?
  `,
    )
    .bind(source, cutoff, limit)
    .all<{ external_id: string }>();
  return results.map((row) => row.external_id);
}

export async function persistVerification(
  db: D1Database,
  source: string,
  ids: string[],
  states: Map<string, "active" | "closed" | "unknown">,
  now: string,
) {
  const statements = ids.flatMap((id) => {
    const state = states.get(id);
    if (!state || state === "unknown")
      return [
        db
          .prepare(
            "UPDATE job_sources SET checked_at = ? WHERE source_id = ? AND external_id = ?",
          )
          .bind(now, source, id),
      ];
    return [
      db
        .prepare(
          `UPDATE job_sources SET status = ?, verified_at = ?, checked_at = ?
        WHERE source_id = ? AND external_id = ?`,
        )
        .bind(state === "closed" ? "EXPIRED" : "ACTIVE", now, now, source, id),
      db
        .prepare(
          `UPDATE jobs SET last_verified_at = ? WHERE id = (
        SELECT job_id FROM job_sources WHERE source_id = ? AND external_id = ?)`,
        )
        .bind(now, source, id),
    ];
  });
  if (statements.length)
    await db.batch([...statements, db.prepare(publishCatalogStatisticsSql)]);
}

const projection = `j.*, (
  SELECT json_group_array(json_object('sourceId', source_id, 'sourceName', name, 'externalId', external_id, 'url', url))
  FROM job_sources WHERE job_id = j.id
) AS refs`;
const discoverable =
  "j.geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE')";
const preferred = `(j.id NOT GLOB 'remoteok--*' OR NOT EXISTS (
  SELECT 1 FROM jobs preferred
  WHERE preferred.remote_match_key = j.remote_match_key
    AND preferred.id NOT GLOB 'remoteok--*'
    AND (preferred.expires_at IS NULL OR preferred.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    AND EXISTS (SELECT 1 FROM job_sources WHERE job_id=preferred.id AND status='ACTIVE')
))`;
const active = `(EXISTS (SELECT 1 FROM job_sources WHERE job_id = j.id AND status = 'ACTIVE') AND ${preferred})`;

function toJob(row: CatalogRow): Job {
  return {
    ...(JSON.parse(row.content) as JobContent),
    id: row.id,
    sourceReferences: JSON.parse(row.refs) as JobReference[],
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    lastVerifiedAt: row.last_verified_at,
    status: row.expired ? "EXPIRED" : "ACTIVE",
  };
}

export async function getJobs(
  db: D1Database,
  limit: number,
  cursor: Cursor | null,
  now: string,
  discovery: "domestic" | "index" = "domestic",
) {
  const inIndex = discovery === "index";
  const domestic = "PORTUGAL_DOMESTIC";
  const international = "INTERNATIONAL_REMOTE_PT_ELIGIBLE";
  const scopes = !inIndex
    ? [domestic]
    : cursor?.scope === international
      ? [international]
      : [domestic, international];
  const results: CatalogRow[] = [];
  for (const scope of scopes) {
    const after =
      cursor && (!cursor.scope || cursor.scope === scope) ? cursor : null;
    const { results: rows } = await db
      .prepare(
        `
      SELECT ${projection}, 0 AS expired FROM jobs j
      WHERE j.geo_scope = ? AND (j.expires_at IS NULL OR j.expires_at > ?) AND ${active}
      ${after ? "AND j.sort_at <= ? AND (j.sort_at, j.id) < (?, ?)" : ""}
      ORDER BY j.sort_at DESC, j.id DESC LIMIT ?
    `,
      )
      .bind(
        scope,
        now,
        ...(after ? [after.at, after.at, after.id] : []),
        limit + 1 - results.length,
      )
      .all<CatalogRow>();
    results.push(...rows);
    if (results.length > limit) break;
  }
  const page = results.slice(0, limit);
  const last = page.at(-1);
  return {
    jobs: page.map((row) => {
      const job = toJob(row);
      return inIndex
        ? {
            ...job,
            detailAvailable: !!job.descriptionExcerpt,
            descriptionExcerpt: null,
          }
        : job;
    }),
    next:
      last && results.length > limit
        ? {
            at: last.sort_at,
            id: last.id,
            scope:
              last.geo_scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
                ? ("INTERNATIONAL_REMOTE_PT_ELIGIBLE" as const)
                : ("PORTUGAL_DOMESTIC" as const),
          }
        : null,
  };
}

export async function getJob(db: D1Database, id: string, now: string) {
  const row = await db
    .prepare(
      `
    SELECT ${projection}, ((j.expires_at IS NOT NULL AND j.expires_at <= ?) OR NOT ${active}) AS expired
    FROM jobs j WHERE j.id = ?
  `,
    )
    .bind(now, id)
    .first<CatalogRow>();
  return row ? toJob(row) : null;
}

export async function getCatalogCounts(
  db: D1Database,
  now: string,
  ephemeral: Job[] = [],
): Promise<CatalogStats & { eligible: number }> {
  const data = await db
    .prepare(
      `
    WITH listed AS MATERIALIZED (
      SELECT geo_scope AS scope, json_extract(content,'$.district') AS district,
        json_extract(content,'$.category') AS category, json_extract(content,'$.sector') AS sector,
        json_extract(content,'$.workModel') AS model, json_extract(content,'$.companyName') AS company
      FROM jobs j WHERE ${discoverable} AND (expires_at IS NULL OR expires_at > ?) AND ${active}
      UNION ALL
      SELECT 'PORTUGAL_DOMESTIC', json_extract(value,'$[0]'), json_extract(value,'$[1]'),
        json_extract(value,'$[2]'), json_extract(value,'$[3]'), json_extract(value,'$[4]') FROM json_each(?)
    )
    SELECT count(*) AS active, count(CASE WHEN scope='PORTUGAL_DOMESTIC' THEN 1 END) AS domestic,
      count(CASE WHEN scope='INTERNATIONAL_REMOTE_PT_ELIGIBLE' THEN 1 END) AS international,
      count(CASE WHEN scope='PORTUGAL_DOMESTIC' AND model='Presencial' THEN 1 END) AS onsite,
      count(CASE WHEN scope='PORTUGAL_DOMESTIC' AND model='Híbrido' THEN 1 END) AS hybrid,
      count(CASE WHEN scope='PORTUGAL_DOMESTIC' AND model='Remoto' THEN 1 END) AS domesticRemote,
      count(CASE WHEN sector='Público' THEN 1 END) AS publicSector,
      count(CASE WHEN sector='Privado' THEN 1 END) AS privateSector,
      count(DISTINCT lower(trim(company))) AS companies,
      (SELECT json_group_object(district, quantity) FROM (SELECT district, count(*) AS quantity FROM listed
        WHERE scope='PORTUGAL_DOMESTIC' AND district IS NOT NULL GROUP BY district)) AS districts,
      (SELECT json_group_object(category, quantity) FROM (SELECT category, count(*) AS quantity FROM listed
        WHERE category IS NOT NULL GROUP BY category)) AS categories
    FROM listed
  `,
    )
    .bind(
      now,
      JSON.stringify(
        ephemeral.map((job) => [
          job.district,
          job.category,
          job.sector,
          job.workModel,
          job.companyName,
        ]),
      ),
    )
    .first<
      Omit<CatalogStats, "districts" | "categories"> & {
        districts: string;
        categories: string;
      }
    >();
  if (!data) throw new Error("Contagens do catálogo indisponíveis");
  return {
    ...data,
    eligible: data.active,
    districts: JSON.parse(data.districts),
    categories: JSON.parse(data.categories),
  };
}

export async function countBySource(db: D1Database, now: string) {
  const { results } = await db
    .prepare(
      `
    SELECT s.source_id, count(DISTINCT s.job_id) AS active FROM job_sources s
    JOIN jobs j ON s.job_id=j.id WHERE s.status='ACTIVE' AND ${discoverable}
    AND (j.expires_at IS NULL OR j.expires_at > ?) AND ${preferred} GROUP BY s.source_id
  `,
    )
    .bind(now)
    .all<{ source_id: string; active: number }>();
  return new Map(results.map((row) => [row.source_id, row.active]));
}

// The first catalog page includes a small public closure window. The browser can
// identify saved expired offers without requesting individual job IDs.
export async function getRecentClosures(db: D1Database, now: string) {
  const cutoff = new Date(Date.parse(now) - 30 * 86_400_000).toISOString();
  const { results } = await db
    .prepare(
      `
    WITH dated AS (
      SELECT id, expires_at AS at FROM jobs WHERE expires_at > ? AND expires_at <= ?
      ORDER BY expires_at DESC LIMIT 100
    ), confirmed AS (
      SELECT job_id AS id, verified_at AS at FROM job_sources js
      WHERE status = 'EXPIRED' AND verified_at > ? AND NOT EXISTS (
        SELECT 1 FROM job_sources open WHERE open.job_id = js.job_id AND open.status = 'ACTIVE'
      ) ORDER BY verified_at DESC LIMIT 100
    ), recent AS (SELECT * FROM dated UNION ALL SELECT * FROM confirmed)
    SELECT id FROM recent GROUP BY id ORDER BY MAX(at) DESC, id LIMIT 100
  `,
    )
    .bind(cutoff, now, cutoff)
    .all<{ id: string }>();
  return results.map(({ id }) => id);
}
