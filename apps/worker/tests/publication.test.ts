import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { alpha } from "../../../tests/fixtures/jobs";
import { jobContent } from "@entrevagas/shared";
import { compactCatalogPage } from "@entrevagas/shared/catalog-transport";
import { persistPage } from "../src/repositories/catalog";
import { publishCatalogStatisticsSql } from "../src/repositories/catalog-statistics";
import { api, type Bindings } from "../src/routes/api";

it("publishes only approved metadata, paginates Bons in memory and rejects replay across queries", async () => {
  const now = new Date();
  const expiresAt = new Date(+now + 60_000).toISOString();
  const make = (sourceId: string, id: string) => {
    const url = "https://example.invalid/" + id;
    return {
      content: jobContent.parse({
        ...alpha,
        title: "Frontend " + id,
        expiresAt: null,
        sourceUrl: url,
        applicationUrl: url,
        descriptionExcerpt: "CONTEÚDO COMPLETO",
      }),
      reference: {
        sourceId,
        sourceName: sourceId,
        externalId: "private-" + id,
        url,
      },
    };
  };
  const page = [
    make("jobicy", "duas"),
    make("jobicy", "tres"),
    make("okemprego", "reservada"),
  ];
  for (const job of page)
    await persistPage(
      env.DB,
      { jobs: [job], fetched: 1, rejected: 0, nextCursor: null },
      now.toISOString(),
    );
  await env.DB.prepare(
    `INSERT INTO job_sources
      SELECT source_id, 'duplicate-' || external_id, job_id, name, url,
             canonical_key, status, verified_at, checked_at
      FROM job_sources
      WHERE external_id = 'private-duas'`,
  ).run();
  await env.DB.prepare(publishCatalogStatisticsSql).run();
  const temporary = make("bonsempregos", "temporaria");
  const bons = {
    ...temporary.content,
    id: "bons-ensaio",
    sourceReferences: [temporary.reference],
    firstSeenAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    lastVerifiedAt: now.toISOString(),
    status: "ACTIVE",
    temporaryUntil: expiresAt,
  };
  let snapshot = { jobs: [bons], expiresAt, attempt: null as null };
  const bindings: Bindings = {
    DB: env.DB,
    PUBLICATION_PERIMETER: "true",
    PUBLIC_CURSOR_SECRET: "a".repeat(32),
    PUBLIC_JOBICY_APPROVAL: "terms-local",
    PUBLIC_BONS_APPROVAL: "fixture-local",
    CATALOG_RATE_LIMIT: { limit: async () => ({ success: true }) },
    BONS_CACHE: {
      idFromName: () => "fixture",
      get: () => ({ fetch: async () => Response.json(snapshot) }),
    } as unknown as DurableObjectNamespace,
  };
  const request = (path: string) =>
    api.request(
      path,
      { headers: { "CF-Connecting-IP": "192.0.2.1" } },
      bindings,
    );
  const summary = await request("/api/catalog");
  expect(summary.headers.get("Cache-Control")).toBe("no-store");
  expect(await summary.json()).toEqual({
    totals: { active: 3, domestic: 3, validUntil: expiresAt },
  });
  const search = "/api/jobs?view=compact&limit=2&q=frontend";
  const first = await request(search);
  expect(first.headers.get("Cache-Control")).toBe("private, no-store");
  const body = await first.text();
  expect(body).not.toContain("private-");
  expect(body).not.toContain("CONTEÚDO COMPLETO");
  expect(body).not.toContain("reservada");
  const result = compactCatalogPage.parse(JSON.parse(body));
  expect(result.jobs.find(({ id }) => id === bons.id)?.temporaryUntil).toBe(
    expiresAt,
  );
  expect(result.nextCursor).toBeTruthy();
  const cursor = "&cursor=" + encodeURIComponent(result.nextCursor!);
  const next = compactCatalogPage.parse(
    await (await request(search + cursor)).json(),
  );
  expect(next.jobs).toHaveLength(1);
  expect(
    next.jobs.every(({ id }) => !result.jobs.some((first) => first.id === id)),
  ).toBe(true);
  expect(
    (await request(search.replace("frontend", "other") + cursor)).status,
  ).toBe(400);
  expect((await request("/api/jobs?view=index&limit=500")).status).toBe(400);
  const temporaryResponse = await request("/api/temporary");
  expect((await temporaryResponse.json<{ jobs: unknown[] }>()).jobs).toEqual(
    [],
  );

  const discovered = result.jobs.find(({ id }) => id !== bons.id)!;
  await env.DB.prepare(
    "INSERT INTO catalog_removals SELECT job_id,? FROM catalog_public_ids WHERE public_id=?",
  )
    .bind(now.toISOString(), discovered.id)
    .run();
  expect((await request("/api/jobs/" + discovered.id)).status).toBe(404);
  const original = page.find(
    (job) => job.reference.url === discovered.sourceUrl,
  )!;
  expect(
    (
      await persistPage(
        env.DB,
        { jobs: [original], fetched: 1, rejected: 0, nextCursor: null },
        now.toISOString(),
      )
    ).inserted,
  ).toBe(0);
  snapshot = {
    ...snapshot,
    jobs: [{ ...bons, temporaryUntil: now.toISOString() }],
  };
  expect((await request("/api/jobs/" + bons.id)).status).toBe(404);
  await env.DB.prepare(
    "UPDATE catalog_statistics SET as_of=? WHERE singleton=1",
  )
    .bind(new Date().toISOString())
    .run();
  expect(await (await request("/api/catalog")).json()).toMatchObject({
    totals: { active: 1, domestic: 1 },
  });
  expect(
    await env.DB.prepare("SELECT count(*) AS n FROM jobs WHERE id=?")
      .bind(bons.id)
      .first("n"),
  ).toBe(0);
});

it("protects the daily budget before querying D1 and degrades when D1 rejects the read", async () => {
  const bindings: Bindings = {
    DB: {
      prepare: () => {
        throw new Error("D1_ERROR: free daily row quota exceeded");
      },
    } as unknown as D1Database,
    PUBLICATION_PERIMETER: "true",
    PUBLIC_CURSOR_SECRET: "a".repeat(32),
    PUBLIC_JOBICY_APPROVAL: "terms-local",
    CATALOG_RATE_LIMIT: { limit: async () => ({ success: false }) },
  };
  const request = (path: string, extra: Partial<Bindings>) =>
    api.request(
      path,
      { headers: { "CF-Connecting-IP": "192.0.2.1" } },
      { ...bindings, ...extra },
    );
  const path = "/api/jobs?view=compact&limit=75";
  const limited = await request(path, {});
  expect(limited.status).toBe(429);
  expect(limited.headers.get("Retry-After")).toBe("60");
  const paused = await request(path, { CATALOG_PAUSED: "true" });
  expect(await paused.json()).toEqual({ error: "CATALOG_PAUSED" });
  expect(paused.status).toBe(503);
  expect(paused.headers.get("Cache-Control")).toBe("no-store");
  expect(
    (await request("/api/health", { CATALOG_PAUSED: "true" })).status,
  ).toBe(200);
  const exhausted = await request(path, {
    CATALOG_RATE_LIMIT: { limit: async () => ({ success: true }) },
  });
  expect(exhausted.status).toBe(503);
  expect(exhausted.headers.get("Retry-After")).toBe("900");
  expect(await exhausted.json()).toEqual({ error: "CATALOG_QUOTA_EXCEEDED" });
});
