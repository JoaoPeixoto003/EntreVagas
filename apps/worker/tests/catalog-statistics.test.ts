import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { expect, it } from "vitest";
import { jobContent, type Job } from "@entrevagas/shared";
import {
  persistPage,
  persistVerification,
  getCatalogCounts,
} from "../src/repositories/catalog";
import {
  publishCatalogStatisticsSql,
  readCatalogStatistics,
  readPublicationTotals,
  readSourceCounts,
} from "../src/repositories/catalog-statistics";
import { api } from "../src/routes/api";

function listing(
  externalId: string,
  sourceId: string,
  title: string,
  companyName: string,
  publishedAt: string,
  expiresAt: string | null = null,
) {
  const url = `https://example.invalid/catalog-stats/${sourceId}/${externalId}`;
  return {
    content: jobContent.parse({
      title,
      companyName,
      sourceUrl: url,
      applicationUrl: url,
      country: "PT",
      district: "Lisboa",
      city: "Lisboa",
      locationLabel: "Lisboa",
      geographicEligibility: "CONFIRMED",
      workModel: "Remoto",
      category: "Tecnologia e IT",
      sector: "Privado",
      employmentType: null,
      experienceLevel: null,
      skills: [],
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      descriptionExcerpt: null,
      publishedAt,
      expiresAt,
      ...(sourceId === "remoteok" && {
        geography: {
          scope: "INTERNATIONAL_REMOTE_PT_ELIGIBLE",
          employerCountry: null,
          applicantCountries: ["PT"],
          worldwide: false,
          restrictions: null,
        },
      }),
    }),
    reference: { sourceId, sourceName: "Fonte sintética", externalId, url },
  };
}

function save(job: ReturnType<typeof listing>, now: string) {
  return persistPage(
    env.DB,
    { jobs: [job], fetched: 1, rejected: 0, nextCursor: null },
    now,
  );
}

it("publishes durable counts with one row read and keeps verification and withdrawal atomic", async () => {
  const now = new Date().toISOString();
  await save(listing("one", "jobicy", "Vaga um", "Empresa A", now), now);
  await save(listing("two", "okemprego", "Vaga dois", "Empresa A", now), now);
  expect(await readCatalogStatistics(env.DB, now)).toEqual(
    await getCatalogCounts(env.DB, now),
  );
  const compare = await env.DB.prepare(
    "SELECT summary FROM catalog_statistics WHERE singleton=1 AND dirty=0",
  ).all();
  expect(compare.meta.rows_read).toBe(1);
  expect(await readSourceCounts(env.DB, now)).toEqual(
    new Map([
      ["jobicy", 1],
      ["okemprego", 1],
    ]),
  );

  await persistVerification(
    env.DB,
    "jobicy",
    ["one"],
    new Map([["one", "closed"]]),
    now,
  );
  expect((await readCatalogStatistics(env.DB, now)).active).toBe(1);
  expect(await readSourceCounts(env.DB, now)).toEqual(
    new Map([["okemprego", 1]]),
  );

  const remove = env.DB.prepare(
    "INSERT INTO catalog_removals VALUES (?,?)",
  ).bind("okemprego--two", now);
  await expect(
    env.DB.batch([
      remove,
      env.DB.prepare(
        "INSERT INTO catalog_statistics (singleton, as_of) VALUES (2, '')",
      ),
    ]),
  ).rejects.toThrow();
  expect((await readCatalogStatistics(env.DB, now)).active).toBe(1);
  expect(await readSourceCounts(env.DB, now)).toEqual(
    new Map([["okemprego", 1]]),
  );
  await env.DB.batch([remove, env.DB.prepare(publishCatalogStatisticsSql)]);
  const response = await api.request(
    "/api/catalog",
    {},
    { DB: env.DB, BONS_ENABLED: "false" },
  );
  expect(await readSourceCounts(env.DB, now)).toEqual(new Map());
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toMatchObject({
    active: 0,
    companies: 0,
    districts: {},
    categories: {},
  });
});

it("corrects expiries, Remote OK replacements and temporary company overlap without persisting offer data", async () => {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const expires = new Date(nowMs + 60_000).toISOString();
  const after = new Date(nowMs + 60_001).toISOString();
  await save(
    listing("remote", "remoteok", "Função remota", "Empresa Remota", now),
    now,
  );
  await save(
    listing(
      "preferred",
      "jobicy",
      "Função remota",
      "Empresa Remota",
      now,
      expires,
    ),
    now,
  );
  await save(
    listing(
      "gone",
      "jobicy",
      "Função nacional",
      "Empresa a expirar",
      now,
      expires,
    ),
    now,
  );
  expect(await readCatalogStatistics(env.DB, now)).toMatchObject({
    active: 2,
    domestic: 2,
    international: 0,
    companies: 2,
  });
  expect(await readSourceCounts(env.DB, now)).toEqual(new Map([["jobicy", 2]]));
  expect(await readSourceCounts(env.DB, after)).toEqual(
    new Map([["remoteok", 1]]),
  );
  expect(await readSourceCounts(env.DB, now)).toEqual(new Map([["jobicy", 2]]));
  const temp = (companyName: string): Job => {
    const { content, reference } = listing(
      "transient",
      "fixture",
      "Marcador temporário",
      companyName,
      now,
    );
    return {
      ...content,
      id: "bons-test",
      status: "ACTIVE",
      sourceReferences: [reference],
      firstSeenAt: now,
      lastSeenAt: now,
      lastVerifiedAt: now,
    };
  };
  expect(
    await readCatalogStatistics(env.DB, after, [
      temp("Empresa Remota"),
      temp(" Empresa TEMP "),
      temp("empresa temp"),
      { ...temp("Cache expirada"), temporaryUntil: expires },
      { ...temp("Vaga expirada"), expiresAt: expires },
    ]),
  ).toMatchObject({
    active: 4,
    eligible: 4,
    domestic: 3,
    international: 1,
    companies: 2,
    domesticRemote: 3,
    districts: { Lisboa: 3 },
    categories: { "Tecnologia e IT": 4 },
  });
  expect(await readCatalogStatistics(env.DB, after)).toMatchObject({
    active: 1,
    domestic: 0,
    international: 1,
    companies: 1,
    districts: {},
  });
  expect(
    await env.DB.prepare(
      "SELECT count(*) AS total FROM catalog_statistics_companies WHERE company='empresa temp'",
    ).first("total"),
  ).toBe(0);
});

it("counts each active source once per job and publishes reference changes without rewriting unchanged memberships", async () => {
  const now = new Date().toISOString();
  const original = listing("one", "fixture-primary", "Vaga", "Empresa", now);
  await save(original, now);
  const sameLink = {
    ...original,
    reference: { ...original.reference, externalId: "alias" },
  };
  await save(sameLink, now);
  await save(
    {
      ...original,
      reference: { ...original.reference, sourceId: "fixture-secondary" },
    },
    now,
  );
  expect((await readSourceCounts(env.DB, now)).get("fixture-primary")).toBe(1);
  expect((await readSourceCounts(env.DB, now)).get("fixture-secondary")).toBe(
    1,
  );
  const noChanges = await env.DB.prepare(publishCatalogStatisticsSql).run();
  expect(noChanges.meta.rows_written).toBe(0);
  await persistVerification(
    env.DB,
    "fixture-primary",
    ["one"],
    new Map([["one", "closed"]]),
    now,
  );
  expect((await readSourceCounts(env.DB, now)).get("fixture-primary")).toBe(1);
  expect((await readSourceCounts(env.DB, now)).get("fixture-secondary")).toBe(
    1,
  );
  await persistVerification(
    env.DB,
    "fixture-primary",
    ["alias"],
    new Map([["alias", "closed"]]),
    now,
  );
  expect(
    (await readSourceCounts(env.DB, now)).get("fixture-primary"),
  ).toBeUndefined();
  expect((await readSourceCounts(env.DB, now)).get("fixture-secondary")).toBe(
    1,
  );
});

it("serves a cached compact page with security headers and without another D1 read", async () => {
  const url =
    "https://catalog-cache.example.invalid/api/jobs?view=compact&limit=75";
  const config = {
    DB: env.DB,
    PUBLIC_CATALOG_CACHE: "true",
    BONS_ENABLED: "false",
    PUBLIC_WEB_ORIGIN: "https://app.example.invalid",
    PUBLIC_WEB_ONLY: "true",
  } as const;
  const request = () =>
    new Request(url, { headers: { Origin: config.PUBLIC_WEB_ORIGIN } });
  const ctx = createExecutionContext();
  const first = await api.fetch(request(), config, ctx);
  expect(first.status).toBe(200);
  const payload = await first.json();
  await waitOnExecutionContext(ctx);

  const cached = await api.fetch(
    request(),
    {
      ...config,
      get DB(): D1Database {
        throw new Error("Cache hit must not read D1");
      },
    },
    createExecutionContext(),
  );
  expect(cached.status).toBe(200);
  expect(cached.headers.get("Cache-Control")).toBe("public, max-age=30");
  expect(cached.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(cached.headers.get("Access-Control-Allow-Origin")).toBe(
    config.PUBLIC_WEB_ORIGIN,
  );
  expect(cached.headers.get("Vary")).toContain("Origin");
  expect(await cached.json()).toEqual(payload);
});

it("counts canonical published jobs once and applies expiry and the ITJobs cutoff", async () => {
  await env.DB.prepare("DELETE FROM jobs").run();
  const ms = Date.now();
  const date = (delta: number) => new Date(ms + delta).toISOString();
  const now = date(0);
  const primary = listing(
    "canonical",
    "okemprego",
    "A",
    "A",
    now,
    date(60_000),
  );
  const alternative = {
    ...primary,
    reference: { ...primary.reference, sourceId: "jobicy" },
  };
  await save(primary, now);
  await save(alternative, now);
  await save(listing("stable", "okemprego", "B", "B", now), now);
  await save(listing("private", "jooble", "C", "C", now), now);
  const remote = listing("international", "remoteok", "Remote", "Intl", now);
  await save(
    { ...remote, reference: { ...remote.reference, sourceId: "jobicy" } },
    now,
  );
  await save(listing("old", "itjobs", "D", "D", now), date(-86_400_000));
  await save(listing("recent", "itjobs", "E", "E", now), now);
  const reference = listing("noncanonical", "jobicy", "F", "F", now);
  await save(
    {
      ...reference,
      content: {
        ...reference.content,
        sourceUrl: "https://example.invalid/other",
      },
    },
    now,
  );
  // Reuse a single source, geography and timestamp for many listings: the
  // request must read the aggregate, regardless of how many jobs it covers.
  const extra = Array.from({ length: 225 }, (_, index) =>
    listing("volume-" + index, "okemprego", "Extra", "Empresa", now),
  );
  await persistPage(
    env.DB,
    { jobs: extra, fetched: extra.length, rejected: 0, nextCursor: null },
    now,
  );
  let rowsRead: number | undefined;
  const observed = {
    prepare: (sql: string) => ({
      bind: (...values: unknown[]) => ({
        first: async () => {
          const result = await env.DB.prepare(sql)
            .bind(...values)
            .all();
          rowsRead = result.meta.rows_read;
          return result.results[0] ?? null;
        },
      }),
    }),
  } as unknown as D1Database;
  expect(
    await readPublicationTotals(observed, now, ["okemprego"], null),
  ).toMatchObject({ active: 227, domestic: 227 });
  expect(rowsRead).toBeLessThan(20);
  const totals = (sources: string[], at = now) =>
    readPublicationTotals(env.DB, at, sources, date(-3_600_000));
  expect(await totals(["okemprego", "jobicy", "itjobs"])).toMatchObject({
    active: 229,
    domestic: 228,
  });
  expect(await totals(["jobicy"])).toMatchObject({ active: 2, domestic: 1 });
  expect(await totals(["jobicy"], date(61_000))).toMatchObject({
    active: 1,
    domestic: 0,
  });
  expect(await totals(["itjobs"])).toMatchObject({ active: 1, domestic: 1 });
  expect(await totals([])).toMatchObject({ active: 0, domestic: 0 });

  await persistVerification(
    env.DB,
    "okemprego",
    ["stable"],
    new Map([["stable", "closed"]]),
    now,
  );
  expect(await totals(["okemprego", "jobicy", "itjobs"])).toMatchObject({
    active: 228,
    domestic: 227,
  });
});
