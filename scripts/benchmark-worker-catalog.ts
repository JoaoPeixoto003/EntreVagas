import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { bootstrapSnapshotSql } from "./okemprego-bootstrap";
import { publishCatalogStatisticsSql } from "../apps/worker/src/repositories/catalog-statistics";
import {
  encodeCatalogJob,
  compactCatalogPage,
} from "@entrevagas/shared/catalog-transport";
import { jobContent, jobId } from "@entrevagas/shared";
import {
  getCatalogCounts,
  getJob,
  getJobs,
  getRecentClosures,
  type Cursor,
} from "../apps/worker/src/repositories/catalog";
import { alpha, beta, remote } from "../tests/fixtures/jobs";

const sizes = [1_500, 10_000, 15_000, 50_000];
const samples = 100;
const now = "2026-12-01T12:00:00.000Z";
const locations = [
  "Lisboa",
  "Porto",
  "Braga",
  "Coimbra",
  "Faro",
  "Aveiro",
  "Setúbal",
  "Viseu",
] as const;
const categories = [
  "Tecnologia e IT",
  "Finanças e contabilidade",
  "Engenharia",
  "Saúde",
  "Logística e transportes",
  "Educação",
  "Comercial e vendas",
  "Hotelaria e turismo",
] as const;
const jobInsert =
  "INSERT INTO jobs (id,sort_at,content,first_seen_at,last_seen_at,last_verified_at,expires_at) VALUES ";
const referenceInsert =
  "INSERT INTO job_sources (source_id,external_id,job_id,name,url,canonical_key,status,verified_at,checked_at) VALUES ";

function* fixture(size: number) {
  for (let n = 0; n < size; n++) {
    // All offered jobs are active. A separate 2% closed cohort exercises the first-page closure list.
    for (const closed of n % 50 === 0 ? [false, true] : [false]) {
      const index = n % locations.length;
      const isRemote = n % 29 === 0;
      const base = isRemote ? remote : n % 2 === 0 ? alpha : beta;
      const id = `benchmark--${closed ? "closed-" : ""}${n}`;
      const url = `https://example.invalid/entrevagas-benchmark/${id}`;
      const published = new Date(
        Date.parse(now) - Math.floor(n / 4) * 1000,
      ).toISOString();
      const expiresAt = closed ? "2026-11-30T12:00:00.000Z" : null;
      const content = jobContent.parse({
        ...base,
        title: `${categories[index]} · Vaga sintética ${n}`,
        companyName: `Entidade sintética ${n % 1201}`,
        category: categories[index],
        ...(!isRemote && {
          district: locations[index],
          city: locations[index],
          locationLabel: locations[index],
        }),
        sector: n % 23 === 0 ? "Público" : "Privado",
        descriptionExcerpt:
          n % 4 === 0
            ? "Descrição sintética de uma vaga para medição do transporte. ".repeat(
                5,
              )
            : null,
        sourceUrl: url,
        applicationUrl: url,
        publishedAt: published,
        expiresAt,
      });
      const reference = [
        isRemote ? "jobicy" : "okemprego",
        id,
        id,
        "Fonte sintética",
        url,
        url,
        closed ? "EXPIRED" : "ACTIVE",
        now,
        now,
      ];
      yield {
        job: [
          jobId.parse(id),
          published,
          JSON.stringify(content),
          now,
          now,
          now,
          expiresAt,
        ],
        references:
          n % 17 === 0
            ? [
                reference,
                [
                  "benchmark",
                  id,
                  id,
                  "Referência sintética",
                  url,
                  url,
                  closed ? "EXPIRED" : "ACTIVE",
                  now,
                  now,
                ],
              ]
            : [reference],
      };
    }
  }
}

function sqlValue(value: SQLInputValue) {
  return value === null
    ? "NULL"
    : "'" + String(value).replaceAll("'", "''") + "'";
}

const [mode, volume, destination] = process.argv.slice(2);
if (mode === "--publication-snapshots") {
  const size = Number(volume);
  if (
    (size !== 128 && !sizes.includes(size)) ||
    !destination ||
    !resolve(destination).startsWith(resolve("artifacts") + sep)
  )
    throw Error("Indica um tamanho válido e um diretório novo em artifacts/.");
  mkdirSync(destination, { mode: 0o700 });
  const timestamp = Date.now() - 3_000;
  for (const changed of [false, true]) {
    const time = new Date(timestamp + (changed ? 1_000 : 0)).toISOString();
    const token = randomUUID();
    const rows = [...fixture(size)]
      .filter(({ job }) => job[6] === null)
      .slice(changed ? 1 : 0)
      .map(({ job }, index) => {
        const id = "okemprego--" + job[0];
        const content = JSON.parse(String(job[2]));
        if (changed && index % 20 === 0) content.title += " revisto";
        const json = JSON.stringify(content);
        return [id, id, content.sourceUrl, json, null];
      });
    const sql = [];
    for (let offset = 0; offset < rows.length; offset += 20) {
      const payload = JSON.stringify(rows.slice(offset, offset + 20));
      sql.push(
        `INSERT INTO okemprego_stage VALUES (${sqlValue(token)},${offset / 20},${sqlValue(payload)},${sqlValue(time)});`,
      );
    }
    const digest = createHash("sha256")
      .update(JSON.stringify(rows))
      .digest("hex");
    if (!changed) {
      const batches = [];
      for (let offset = 0; offset < sql.length; offset += 10)
        batches.push(bootstrapSnapshotSql(token, time, offset, offset + 10));
      writeFileSync(
        resolve(destination, "initial-bootstrap.sql"),
        batches.join("\n") + "\n",
        { flag: "wx", mode: 0o600 },
      );
      const tranches = resolve(destination, "bootstrap-tranches");
      mkdirSync(tranches, { mode: 0o700 });
      batches.forEach((batch, index) =>
        writeFileSync(
          resolve(
            tranches,
            `bootstrap-${String(index + 1).padStart(3, "0")}.sql`,
          ),
          batch + "\n",
          { flag: "wx", mode: 0o600 },
        ),
      );
    }
    const publish = `INSERT INTO okemprego_publish VALUES (${sqlValue(token)},${sqlValue(time)},${sqlValue(time)},${sqlValue(digest)},${rows.length},${rows.length});`;
    writeFileSync(
      resolve(destination, changed ? "delta-stage.sql" : "initial-stage.sql"),
      sql.join("\n") + "\n",
      { flag: "wx", mode: 0o600 },
    );
    writeFileSync(
      resolve(
        destination,
        changed ? "delta-publish.sql" : "initial-publish.sql",
      ),
      publish + "\n" + publishCatalogStatisticsSql + ";\n",
      { flag: "wx", mode: 0o600 },
    );
  }
} else if (mode === "--sql") {
  const size = Number(volume);
  if (
    !sizes.includes(size) ||
    !destination ||
    !resolve(destination).startsWith(resolve("artifacts") + sep)
  )
    throw Error("Indica um tamanho válido e um ficheiro dentro de artifacts/.");
  // Inserts only, for a migrated, explicitly verified disposable target. No credentials or network.
  const statements: string[] = [];
  for (const { job, references } of fixture(size)) {
    statements.push(jobInsert + "(" + job.map(sqlValue).join(",") + ");");
    for (const reference of references)
      statements.push(
        referenceInsert + "(" + reference.map(sqlValue).join(",") + ");",
      );
  }
  writeFileSync(destination, statements.join("\n") + "\n", { flag: "wx" });
} else {
  if (mode)
    throw Error(
      "Usa o benchmark local sem argumentos, --sql ou --publication-snapshots.",
    );
  for (const size of sizes) await benchmark(size);
}

function localBinding(
  sqlite: DatabaseSync,
  observe: (elapsed: number, rows: number) => void,
) {
  return {
    prepare(sql: string) {
      return {
        bind(...args: SQLInputValue[]) {
          return {
            async all() {
              const start = performance.now();
              const results = sqlite.prepare(sql).all(...args);
              observe(performance.now() - start, results.length);
              return { results };
            },
            async first() {
              const start = performance.now();
              const row = sqlite.prepare(sql).get(...args);
              observe(performance.now() - start, row ? 1 : 0);
              return row ?? null;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
}

async function benchmark(size: number) {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = resolve("apps/worker/migrations");
  for (const file of readdirSync(migrations)
    .filter((file) => file.endsWith(".sql"))
    .sort())
    sqlite.exec(readFileSync(resolve(migrations, file), "utf8"));
  const insertJob = sqlite.prepare(jobInsert + "(?,?,?,?,?,?,?)");
  const insertRef = sqlite.prepare(referenceInsert + "(?,?,?,?,?,?,?,?,?)");
  sqlite.exec("BEGIN");
  for (const { job, references } of fixture(size)) {
    insertJob.run(...job);
    for (const reference of references) insertRef.run(...reference);
  }
  sqlite.exec("COMMIT");
  const referenceCount = Number(
    sqlite.prepare("SELECT count(*) AS n FROM job_sources").get()?.n,
  );
  let queries = 0,
    rows = 0,
    sqlMs = 0;
  const db = localBinding(sqlite, (elapsed, returned) => {
    sqlMs += elapsed;
    queries++;
    rows += returned;
  });
  const locate = async (position: number): Promise<Cursor> => {
    const row = sqlite
      .prepare(
        `
      SELECT j.sort_at, j.id, j.geo_scope FROM jobs j
      WHERE j.expires_at IS NULL
      ORDER BY j.geo_scope DESC, j.sort_at DESC, j.id DESC LIMIT 1 OFFSET ?
    `,
      )
      .get(position);
    return {
      at: String(row?.sort_at),
      id: String(row?.id),
      scope: row?.geo_scope as Cursor["scope"],
    };
  };
  const middle = await locate(Math.floor(size / 2));
  const tail = await locate(size - 350);
  const routes = [
    "compact-200",
    "compact-500-middle",
    "compact-500-tail",
    "index-500",
    "detail",
    "catalog",
  ] as const;
  type Route = (typeof routes)[number];
  const resultRows: Record<Route, Record<string, number>[]> = {
    "compact-200": [],
    "compact-500-middle": [],
    "compact-500-tail": [],
    "index-500": [],
    detail: [],
    catalog: [],
  };
  const expected = new Map<Route, number>([
    ["compact-200", 200],
    ["compact-500-middle", 500],
    ["compact-500-tail", 349],
    ["index-500", 500],
  ]);
  for (let n = -7; n < samples; n++) {
    for (let routeIndex = 0; routeIndex < routes.length; routeIndex++) {
      const route = routes[(routeIndex + n + 7) % routes.length];
      queries = 0;
      rows = 0;
      sqlMs = 0;
      const start = performance.now();
      let buildMs = 0;
      let payload: unknown;
      if (route === "catalog") {
        const counts = await getCatalogCounts(db, now);
        if (counts.active !== size)
          throw Error("Catálogo sintético com contagem inesperada");
        payload = counts;
      } else if (route === "detail") {
        payload = await getJob(db, `benchmark--${((n + 7) * 127) % size}`, now);
        if (!payload) throw Error("Detalhe sintético indisponível");
      } else {
        const cursor =
          route === "compact-500-middle"
            ? middle
            : route === "compact-500-tail"
              ? tail
              : null;
        const { jobs, next } = await getJobs(
          db,
          route === "compact-200" ? 200 : 500,
          cursor,
          now,
          "index",
        );
        const recentlyClosedIds = cursor
          ? []
          : await getRecentClosures(db, now);
        if (jobs.length !== expected.get(route))
          throw Error(`Página inesperada: ${route} ${jobs.length}`);
        const build = performance.now();
        payload = {
          ...(route === "index-500" ? {} : { format: "compact-v1" }),
          jobs: route === "index-500" ? jobs : jobs.map(encodeCatalogJob),
          nextCursor: next ? btoa(JSON.stringify(next)) : null,
          recentlyClosedIds,
        };
        buildMs = performance.now() - build;
      }
      const serialize = performance.now();
      const body = JSON.stringify(payload);
      const response = new Response(body, {
        headers: { "content-type": "application/json" },
      });
      const serializeMs = performance.now() - serialize;
      const total = performance.now() - start;
      const browser = performance.now();
      if (route.startsWith("compact"))
        compactCatalogPage.parse(await response.json());
      const browserMs = route.startsWith("compact")
        ? performance.now() - browser
        : 0;
      if (n >= 0)
        resultRows[route].push({
          total,
          sqlMs,
          mappingMs: Math.max(0, total - sqlMs - buildMs - serializeMs),
          buildMs,
          serializeMs,
          browserMs,
          queries,
          rows,
          bytes: Buffer.byteLength(body),
        });
    }
  }
  for (const route of routes) {
    const rows = resultRows[route];
    const fields = [
      "total",
      "sqlMs",
      "mappingMs",
      "buildMs",
      "serializeMs",
      "browserMs",
    ] as const;
    const durations = Object.fromEntries(
      fields.map((field) => {
        const values = rows.map((row) => row[field]);
        return [
          field,
          {
            p50: percentile(values, 0.5),
            p95: percentile(values, 0.95),
            p99: percentile(values, 0.99),
            max: percentile(values, 1),
          },
        ];
      }),
    );
    console.log(
      JSON.stringify({
        size,
        referenceCount,
        route,
        samples,
        durations,
        queries: rows[0].queries,
        rowsReturned: rows[0].rows,
        bytes: rows[0].bytes,
      }),
    );
  }
  sqlite.close();
}
