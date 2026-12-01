import { DatabaseSync } from "node:sqlite";
import type { SQLInputValue } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { resolve } from "node:path";
import {
  filterJobs,
  defaultFilters,
} from "../apps/web/src/features/catalog/filters";
import {
  getJobs,
  getCatalogCounts,
} from "../apps/worker/src/repositories/catalog";
import type { Cursor } from "../apps/worker/src/repositories/catalog";
import type { Job } from "@entrevagas/shared";
import { encodeCatalogJob } from "@entrevagas/shared/catalog-transport";
import { alpha, beta } from "../tests/fixtures/jobs";

const now = "2026-11-30T23:59:59.000Z";
const migrations = resolve("apps/worker/migrations");

function localBinding(sqlite: DatabaseSync) {
  function prepare(sql: string) {
    const statement = sqlite.prepare(sql);
    const bind = (...args: SQLInputValue[]) => ({
      all: async () => ({ results: statement.all(...args) }),
      first: async () => statement.get(...args) ?? null,
    });
    return { bind };
  }
  return { prepare } as unknown as D1Database;
}

for (const size of [10_000, 25_000, 50_000]) {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(resolve(migrations, file), "utf8"));
  }
  const insertJob = sqlite.prepare(
    "INSERT INTO jobs (id,sort_at,content,first_seen_at,last_seen_at,last_verified_at) VALUES (?,?,?,?,?,?)",
  );
  const insertRef = sqlite.prepare(
    "INSERT INTO job_sources (source_id,external_id,job_id,name,url,canonical_key,status,verified_at,checked_at) VALUES ('bench',?,?, 'Benchmark',?,?,'ACTIVE',?,?)",
  );
  const start = performance.now();
  sqlite.exec("BEGIN");
  for (let index = 0; index < size; index++) {
    const id = `benchmark-${index}`;
    const url = `https://example.org/jobs/${id}`;
    const base = index % 2 === 0 ? alpha : beta;
    const published = new Date(Date.parse(now) - index * 1000).toISOString();
    insertJob.run(
      id,
      published,
      JSON.stringify({
        ...base,
        title: `${base.title} ${index}`,
        companyName: `Benchmark ${index % 1213}`,
        sourceUrl: url,
        applicationUrl: url,
        publishedAt: published,
      }),
      now,
      now,
      now,
    );
    insertRef.run(id, id, url, url, now, now);
  }
  sqlite.exec("COMMIT");
  const insertMs = performance.now() - start;
  const db = localBinding(sqlite);
  const all: Job[] = [];
  let cursor: Cursor | null = null;
  let firstMs = 0;
  let rawBytes = 0;
  let gzipBytes = 0;
  let pages = 0;
  const indexStart = performance.now();
  do {
    const mark = performance.now();
    const page = await getJobs(db, cursor ? 500 : 200, cursor, now, "index");
    if (pages === 0) firstMs = performance.now() - mark;
    all.push(...page.jobs);
    const wire = JSON.stringify({
      format: "compact-v1",
      jobs: page.jobs.map(encodeCatalogJob),
      nextCursor: page.next,
    });
    rawBytes += Buffer.byteLength(wire);
    gzipBytes += gzipSync(wire).byteLength;
    cursor = page.next;
    pages++;
  } while (cursor);
  const indexMs = performance.now() - indexStart;
  const searchStart = performance.now();
  const matches = filterJobs(
    all.map((job) => ({ job, snapshot: job })),
    { ...defaultFilters, district: "Lisboa", query: "frontend react" },
    Date.parse(now),
  );
  const searchMs = performance.now() - searchStart;
  const repeatedStart = performance.now();
  const repeated = filterJobs(
    all.map((job) => ({ job, snapshot: job })),
    { ...defaultFilters, district: "Porto", query: "contabilidade excel" },
    Date.parse(now),
  );
  const repeatedMs = performance.now() - repeatedStart;
  const countStart = performance.now();
  const counts = await getCatalogCounts(db, now);
  const statsMs = performance.now() - countStart;
  if (
    new Set(all.map((job) => job.id)).size !== size ||
    counts.active !== size ||
    matches.length !== size / 2 ||
    repeated.length !== size / 2
  )
    throw new Error("Contagem do benchmark incorreta");
  const round = (value: number) => Math.round(value * 10) / 10;
  console.log(
    JSON.stringify({
      jobs: size,
      matches: matches.length,
      pages,
      insertMs: round(insertMs),
      firstMs: round(firstMs),
      indexMs: round(indexMs),
      filterMs: round(searchMs),
      repeatedMs: round(repeatedMs),
      statsMs: round(statsMs),
      rawBytes,
      gzipBytes,
    }),
  );
  sqlite.close();
}
