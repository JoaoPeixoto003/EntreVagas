import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { expect, it } from "vitest";
import { compactCatalogPage } from "@entrevagas/shared/catalog-transport";
import { alpha } from "../../../tests/fixtures/jobs";
import { jobContent } from "@entrevagas/shared";
import { persistPage } from "../src/repositories/catalog";
import { api } from "../src/routes/api";

it("searches eligible durable jobs before pagination and keeps the text index current", async () => {
  const now = new Date().toISOString();
  const listings = [
    ["one", "Engenheira de Saúde", "Porto"],
    ["two", "Engenheiro de Saúde", "Porto"],
    ["three", "Engenheira de Saúde", "Lisboa"],
    ["four", "Emprego recente", "Porto"],
  ] as const;
  const jobs = listings.map(([id, title, district], index) => {
    const url = "https://example.invalid/search/" + id;
    return {
      content: jobContent.parse({
        ...alpha,
        skills: ["C++", "Análise de dados"],
        title,
        district,
        city: district,
        publishedAt: new Date(
          Date.parse(now) - (4 - index) * 1000,
        ).toISOString(),
        sourceUrl: url,
        applicationUrl: url,
      }),
      reference: {
        sourceId: "okemprego",
        externalId: id,
        sourceName: "Sintética",
        url,
      },
    };
  });
  const ingest = (entries: typeof jobs) =>
    persistPage(
      env.DB,
      {
        jobs: entries,
        fetched: entries.length,
        rejected: 0,
        nextCursor: null,
      },
      now,
    );
  await ingest(jobs);

  const search = async (term: string, cursor?: string) => {
    const params = new URLSearchParams({
      view: "compact",
      limit: "1",
      q: term,
      skill: "C++",
      filters: JSON.stringify({
        district: "Porto",
        domestic: true,
        model: ["Remoto"],
      }),
    });
    if (cursor) params.set("cursor", cursor);
    const response = await api.request(
      "/api/jobs?" + params,
      {},
      {
        DB: env.DB,
        PUBLIC_CATALOG_CACHE: "true",
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    return compactCatalogPage.parse(await response.json());
  };

  const first = await search("engenheir saude");
  expect(first.jobs.map(({ id }) => id)).toEqual(["okemprego--two"]);
  expect(first.nextCursor).toBeTruthy();
  const second = await search("engenheir saude", first.nextCursor!);
  expect(second.jobs.map(({ id }) => id)).toEqual(["okemprego--one"]);
  expect(second.nextCursor).toBeNull();

  await ingest([
    { ...jobs[1], content: { ...jobs[1].content, title: "Função alterada" } },
  ]);
  await env.DB.prepare("DELETE FROM jobs WHERE id=?")
    .bind("okemprego--one")
    .run();
  expect((await search("saude")).jobs).toEqual([]);
  expect((await search("alterada")).jobs.map(({ id }) => id)).toEqual([
    "okemprego--two",
  ]);
  expect((await search('"""')).jobs).toEqual([]);
});

it("keeps customised filters out of the shared cache and caches the default domestic scope", async () => {
  const config = { DB: env.DB, PUBLIC_CATALOG_CACHE: "true" } as const;
  const url = (filters: object) =>
    "https://scope-cache.example.invalid/api/jobs?" +
    new URLSearchParams({
      view: "compact",
      limit: "75",
      filters: JSON.stringify(filters),
    });
  const custom = url({
    district: "Marcador privado de ensaio",
    domestic: true,
  });
  const context = createExecutionContext();
  const response = await api.fetch(new Request(custom), config, context);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  await response.json();
  await waitOnExecutionContext(context);
  const cacheKey = (href: string) => {
    const key = new URL(href);
    key.searchParams.set("__ev_cache", "rc1");
    key.searchParams.sort();
    return new Request(key);
  };
  expect(await caches.default.match(cacheKey(custom))).toBeUndefined();

  const domestic = url({ domestic: true });
  const standardContext = createExecutionContext();
  const standard = await api.fetch(
    new Request(domestic),
    config,
    standardContext,
  );
  expect(standard.status).toBe(200);
  await standard.json();
  await waitOnExecutionContext(standardContext);
  expect(await caches.default.match(cacheKey(domestic))).toBeDefined();
});
