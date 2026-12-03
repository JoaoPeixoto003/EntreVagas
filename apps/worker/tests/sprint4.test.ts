import { env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { expect, it, vi } from "vitest";
import { compactCatalogPage } from "@entrevagas/shared/catalog-transport";
import { bonsSnapshot } from "../src/ingestion/bons-cache";
import { persistPage, persistVerification } from "../src/repositories/catalog";
import { api } from "../src/routes/api";
import { bonsEmpregosFeed } from "../src/sources/adapters/bonsempregos";
import { normalizeJobicy } from "../src/sources/adapters/jobicy";
import { readBounded } from "../src/sources/http";

it("bounds public queries and sets security and exact-origin CORS headers", async () => {
  const origin = "https://entrevagas.pages.dev";
  const request = (path: string, init?: RequestInit) =>
    api.request(path, init, { DB: env.DB, PUBLIC_WEB_ORIGIN: origin });
  const result = await request("/api/health", { headers: { Origin: origin } });
  expect(result.headers.get("Access-Control-Allow-Origin")).toBe(origin);
  expect(result.headers.get("Vary")).toContain("Origin");
  expect(result.headers.get("Access-Control-Allow-Credentials")).toBeNull();
  expect(result.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(result.headers.get("X-Frame-Options")).toBe("DENY");
  expect(result.headers.get("Content-Security-Policy")).toContain(
    "frame-ancestors 'none'",
  );
  expect(
    (
      await request("/api/health", {
        headers: { Origin: "https://unrelated.example" },
      })
    ).headers.get("Access-Control-Allow-Origin"),
  ).toBeNull();

  for (const [path, status] of [
    ["/api/sources?profile=private", 400],
    ["/api/jobs?view=compact&limit=501", 400],
    ["/api/jobs?view=compact&limit=200&limit=300", 400],
    ["/api/jobs?cursor=" + "a".repeat(513), 414],
    ["/api/jobs/" + "a".repeat(129), 414],
    ["/api/jobs/%3Cinvalid%3E", 400],
    ["/__scheduled", 404],
    ["/api/sync", 404],
  ] as const) {
    const response = await request(path);
    expect(response.status, path).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  }
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
    const response = await request("/api/jobs", { method });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
  }
  expect((await request("/api/health", { method: "HEAD" })).status).toBe(200);
});

it("limits repeat requests through the configured platform binding before accessing D1", async () => {
  const limiter = { limit: vi.fn().mockResolvedValue({ success: false }) };
  const result = await api.request(
    "/api/jobs?view=compact",
    { headers: { "CF-Connecting-IP": "192.0.2.1" } },
    { DB: env.DB, CATALOG_RATE_LIMIT: limiter },
  );
  expect(result.status).toBe(429);
  expect(result.headers.get("Retry-After")).toBe("60");
  expect(limiter.limit).toHaveBeenCalledOnce();
});

it("supports the compact public contract and withholds expired listing metadata", async () => {
  const date = new Date().toISOString();
  const item = normalizeJobicy({
    id: 155001,
    url: "https://jobicy.com/jobs/155001-demo",
    jobTitle: "Demo Portugal",
    companyName: "Fixture",
    jobGeo: "Portugal",
    pubDate: date,
  })!;
  await persistPage(
    env.DB,
    { jobs: [item], fetched: 1, rejected: 0, nextCursor: null },
    date,
  );
  const apiRequest = (path: string) => api.request(path, {}, { DB: env.DB });
  const response = await apiRequest("/api/jobs?view=compact&limit=500");
  const envelope = await response.json<{ jobs: Record<string, unknown>[] }>();
  const row = envelope.jobs.find(({ id }) => id === "jobicy--155001")!;
  expect(row).toBeDefined();
  expect(row).not.toHaveProperty("descriptionExcerpt");
  expect(row).not.toHaveProperty("applicationUrl");
  const result = compactCatalogPage.parse(envelope);
  expect(result.jobs.find(({ id }) => id === "jobicy--155001")).toMatchObject({
    sourceUrl: item.reference.url,
    applicationUrl: item.reference.url,
    sourceReferences: [item.reference],
    descriptionExcerpt: null,
  });
  await persistVerification(
    env.DB,
    "jobicy",
    ["155001"],
    new Map([["155001", "closed"]]),
    date,
  );
  const closed = await apiRequest("/api/jobs/jobicy--155001");
  expect(closed.status).toBe(410);
  expect(await closed.json()).toEqual({ error: "EXPIRED" });
});

it("rejects oversized, malformed and invalid UTF-8 external responses", async () => {
  await expect(readBounded(new Response('{"valid":true}'), 6)).rejects.toThrow(
    "limite",
  );
  await expect(readBounded(new Response('{"missing"'), 256)).rejects.toThrow();
  await expect(
    readBounded(new Response(new Uint8Array([0x22, 0xff, 0x22])), 256),
  ).rejects.toThrow();
  await expect(
    readBounded(new Response('{"valid":true}'), 256),
  ).resolves.toEqual({ valid: true });
});

it("keeps Bons listings in memory and rejects expired or disabled data", async () => {
  const namespace = env.BONS_CACHE;
  const stub = namespace.get(namespace.idFromName("portugal"));
  const app = (path: string, enabled: "true" | "false" = "true") =>
    api.request(
      path,
      {},
      { DB: env.DB, BONS_CACHE: namespace, BONS_ENABLED: enabled },
    );
  const snapshot = await bonsSnapshot(namespace);
  expect(snapshot.attempt).toBeNull();
  const cold = await app("/api/temporary");
  expect(cold.status).toBe(503);
  expect(Number(cold.headers.get("Retry-After"))).toBeGreaterThanOrEqual(60);
  expect(cold.headers.get("Access-Control-Expose-Headers")).toContain(
    "Retry-After",
  );
  const durable = await app("/api/catalog");
  expect(durable.status).toBe(200);
  const durableCount = (await durable.json<{ active: number }>()).active;
  expect((await stub.fetch("https://bons.internal/refresh")).status).toBe(405);
  const marker = "Bons synthetic listing for retention review";
  await runInDurableObject(stub, async (instance, state) => {
    const fetchFeed = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        total: 1,
        jobs: [
          {
            jobid: 982135,
            jobtitle: marker,
            jobcompany: "Fixture",
            jobloc: "Lisboa",
            joburl: "https://www.bonsempregos.com/oferta-emprego/fixture",
          },
        ],
      }),
    );
    try {
      await instance.fetch(
        new Request("https://bons.internal/refresh", { method: "POST" }),
      );
      expect(fetchFeed).toHaveBeenCalledExactlyOnceWith(
        bonsEmpregosFeed,
        expect.objectContaining({
          cf: { cacheTtlByStatus: { "100-599": -1 } },
        }),
      );
      const entries = [...(await state.storage.list()).entries()];
      expect(entries).toMatchObject([
        ["attempt", { counts: { fetched: 1, eligible: 1, inserted: 1 } }],
      ]);
      expect(JSON.stringify(entries)).not.toContain(marker);
    } finally {
      fetchFeed.mockRestore();
    }
  });
  const ready = await app("/api/temporary");
  expect(ready.headers.get("Cache-Control")).toBe("no-store");
  expect(await ready.json()).toMatchObject({
    enabled: true,
    expiresAt: expect.any(String),
    serverTime: expect.any(String),
    jobs: [{ title: marker }],
  });
  expect(await (await app("/api/catalog")).json()).toMatchObject({
    active: durableCount + 1,
  });
  expect(
    await env.DB.prepare(
      "SELECT count(*) FROM jobs WHERE instr(content, ?) > 0",
    )
      .bind(marker)
      .first("count(*)"),
  ).toBe(0);
  await runInDurableObject(stub, async (instance) => {
    const fixture = instance as unknown as {
      cache: { jobs: []; until: number };
    };
    fixture.cache = { jobs: [], until: Date.now() - 1 };
  });
  expect((await app("/api/temporary")).status).toBe(503);
  expect(await (await app("/api/catalog")).json()).toMatchObject({
    active: durableCount,
  });
  expect((await bonsSnapshot(namespace)).jobs).toEqual([]);
  expect(await (await app("/api/temporary", "false")).json()).toMatchObject({
    enabled: false,
    jobs: [],
    expiresAt: null,
  });
});
