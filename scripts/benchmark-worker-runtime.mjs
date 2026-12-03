import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
const require = createRequire(import.meta.url);
const wrangler = require("wrangler");
const { Miniflare, convertV4MiniflareOptions } = createRequire(
  require.resolve("wrangler"),
)("miniflare");
const scriptPath = resolve("apps/worker/dist/index.js");
const sizes = [1500, 10000, 15000, 50000];
const requestedSize = process.argv[2] ? Number(process.argv[2]) : null;
if (requestedSize !== null && !sizes.includes(requestedSize))
  throw Error("Indica um tamanho válido: 1500, 10000, 15000 ou 50000.");
function percentile(samples, fraction) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(3));
}
for (const size of requestedSize === null ? sizes : [requestedSize]) {
  const start = performance.now();
  let externalRequests = 0;
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath,
      d1Databases: { DB: "bench-d1-" + size },
      compatibilityDate: "2026-11-30",
      bindings: { BONS_ENABLED: "false", PUBLIC_CATALOG_CACHE: "false" },
      outboundService: () => {
        externalRequests++;
        return new globalThis.Response("Unexpected external call", {
          status: 503,
        });
      },
    }),
  );
  try {
    const db = await runtime.getD1Database("DB");
    for (const file of readdirSync("apps/worker/migrations")
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync("apps/worker/migrations/" + file, "utf8");
      await db.batch(
        wrangler.unstable_splitSqlQuery(sql).map((sql) => db.prepare(sql)),
      );
    }
    const lines = readFileSync(
      "artifacts/worker-benchmark/catalog-" + size + ".sql",
      "utf8",
    )
      .trim()
      .split("\n");
    let rowsWritten = 0,
      bytes = 0;
    for (let i = 0; i < lines.length; i += 320) {
      for (const { meta } of await db.batch(
        lines.slice(i, i + 320).map((sql) => db.prepare(sql)),
      )) {
        rowsWritten += meta.rows_written;
        bytes = meta.size_after;
      }
    }
    const seedMs = performance.now() - start;
    const publication = await db
      .prepare(
        "UPDATE catalog_statistics SET as_of=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE singleton=1",
      )
      .run();
    const summary = await db
      .prepare(
        "SELECT summary FROM catalog_statistics WHERE singleton=1 AND dirty=0",
      )
      .all();
    async function get(path) {
      const start = performance.now();
      const r = await runtime.dispatchFetch("http://bench.local" + path);
      if (!r.ok) throw Error(path + " " + r.status);
      const payload = await r.json();
      return { ms: performance.now() - start, payload };
    }
    const first = "/api/jobs?view=compact&limit=200";
    const page = await get(first);
    const next =
      "/api/jobs?view=compact&limit=500&cursor=" +
      encodeURIComponent(page.payload.nextCursor);
    if (
      page.payload.jobs.length !== 200 ||
      (await get(next)).payload.jobs.length !== 500 ||
      (await get("/api/catalog")).payload.active !== size
    )
      throw Error("Fixture inconsistente");
    const first75 = "/api/jobs?view=compact&limit=75";
    const next150 =
      "/api/jobs?view=compact&limit=150&cursor=" +
      encodeURIComponent((await get(first75)).payload.nextCursor);
    const routes = {
      first,
      next,
      detail: "/api/jobs/benchmark--1",
      catalog: "/api/catalog",
      sources: "/api/sources",
      first75,
      next150,
    };
    const timings = {};
    for (const [name, path] of Object.entries(routes)) {
      const elapsed = [];
      for (let i = 0; i < 25; i++) elapsed.push((await get(path)).ms);
      timings[name] = {
        samples: elapsed.length,
        p50: percentile(elapsed, 0.5),
        p95: percentile(elapsed, 0.95),
        p99: percentile(elapsed, 0.99),
        max: Math.max(...elapsed),
      };
    }
    const mixed = [];
    for (let i = 0; i < 6; i++)
      mixed.push(
        ...(
          await Promise.all([
            get(first),
            get(next),
            get(routes.detail),
            get(routes.catalog),
          ])
        ).map((x) => x.ms),
      );
    if (externalRequests) throw Error("Chamadas externas no benchmark local");
    console.log(
      JSON.stringify({
        size,
        bytes,
        rowsWritten,
        seedMs,
        statistics: {
          rowsRead: summary.meta.rows_read,
          publicationReads: publication.meta.rows_read,
          publicationWrites: publication.meta.rows_written,
        },
        timings,
        mixed: {
          concurrency: 4,
          samples: mixed.length,
          p50: percentile(mixed, 0.5),
          p95: percentile(mixed, 0.95),
          max: Math.max(...mixed),
        },
      }),
    );
  } finally {
    await runtime.dispose();
  }
}
