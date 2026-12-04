import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { catalogPage, jobSchema } from "@entrevagas/shared";
import { scheduledSync, syncSource } from "../src/ingestion/sync";
import {
  getJob,
  persistPage,
  persistVerification,
} from "../src/repositories/catalog";
import { api } from "../src/routes/api";
import { jobicy, normalizeJobicy } from "../src/sources/adapters/jobicy";
import type { IncomingJob, SourcePage } from "../src/sources/contracts";
import { SourceError } from "../src/sources/http";

const now = new Date().toISOString();
const db = env.DB;
const listing = (id: number, url = `https://jobicy.com/jobs/${id}-test`) =>
  normalizeJobicy({
    id,
    url,
    jobTitle: "Python Engineer",
    companyName: "Fixture Employer",
    jobGeo: "Portugal",
    pubDate: now,
  })!;
const page = (...jobs: IncomingJob[]): SourcePage => ({
  jobs,
  fetched: jobs.length,
  rejected: 0,
  nextCursor: null,
});

beforeEach(async () => {
  await db.batch(
    ["sync_runs", "source_sync_state", "job_sources", "jobs"].map((table) =>
      db.prepare(`DELETE FROM ${table}`),
    ),
  );
});

describe("D1 public catalog", () => {
  it("persists Jobicy publication listings without their excerpt, preserving its derived skills", async () => {
    const raw = {
      id: 61,
      url: "https://jobicy.com/jobs/61-test",
      jobTitle: "Engineer",
      companyName: "Fixture Employer",
      jobGeo: "Portugal",
      jobExcerpt: "<p>Python and SQL</p>",
      pubDate: now,
    };
    const existing = normalizeJobicy(raw)!;
    await persistPage(db, page(existing), now);
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) =>
        new URL(String(input)).pathname.endsWith("/status")
          ? Response.json({ success: true, jobs: [] })
          : Response.json({ success: true, jobs: [raw] }),
      );
    try {
      await scheduledSync(db, Date.now(), true);
      expect(await getJob(db, "jobicy--61", now)).toMatchObject({
        descriptionExcerpt: null,
        skills: existing.content.skills,
        sourceUrl: raw.url,
      });
      expect(existing.content).toMatchObject({
        descriptionExcerpt: "Python and SQL",
      });
      expect(existing.content.skills).toContain("Python");
    } finally {
      fetch.mockRestore();
    }
  });

  it("applies migrations, persists listings and is idempotent by external ID", async () => {
    expect((await persistPage(db, page(listing(1)), now)).inserted).toBe(1);
    expect(
      await persistPage(
        db,
        page(listing(1, "https://jobicy.com/jobs/1-updated")),
        now,
      ),
    ).toMatchObject({ inserted: 0, duplicates: 1 });
    expect(
      await db.prepare("SELECT COUNT(*) AS total FROM jobs").first("total"),
    ).toBe(1);
    expect(await getJob(db, "jobicy--1", now)).toMatchObject({
      id: "jobicy--1",
      sourceUrl: "https://jobicy.com/jobs/1-updated",
    });
  });

  it("merges canonical identities across sources while preserving distinctly identified similar postings", async () => {
    const first = listing(1);
    const differentSource = {
      ...first,
      reference: {
        ...first.reference,
        sourceId: "partner",
        externalId: "12",
        url: first.reference.url + "?utm_source=partner",
      },
    };
    await persistPage(db, page(first, listing(2)), now);
    expect((await persistPage(db, page(differentSource), now)).duplicates).toBe(
      1,
    );
    expect((await getJob(db, "jobicy--1", now))?.sourceReferences).toHaveLength(
      2,
    );
    expect(await getJob(db, "jobicy--2", now)).not.toBeNull();
  });

  it("keeps active rows after a failed sync and expires explicitly closed rows only", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce(page(listing(1), listing(2)))
      .mockRejectedValueOnce(new SourceError("Indisponível", 503));
    const source = { ...jobicy, fetchPage, verify: undefined };
    const timestamp = Date.now();
    expect((await syncSource(db, source, timestamp)).state).toBe("success");
    expect((await syncSource(db, source, timestamp + 1000)).state).toBe(
      "skipped",
    );
    expect(
      (await syncSource(db, source, timestamp + source.minimumIntervalMs))
        .state,
    ).toBe("failed");
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(await getJob(db, "jobicy--1", now)).toMatchObject({
      status: "ACTIVE",
    });
    await persistVerification(
      db,
      "jobicy",
      ["1", "2"],
      new Map([
        ["1", "closed"],
        ["2", "unknown"],
      ]),
      now,
    );
    expect(await getJob(db, "jobicy--1", now)).toMatchObject({
      status: "EXPIRED",
    });
    expect(await getJob(db, "jobicy--2", now)).toMatchObject({
      status: "ACTIVE",
    });
    const defaultResponse = await api.request("/api/jobs", {}, { DB: db });
    expect(catalogPage.parse(await defaultResponse.json()).jobs).toEqual([]);
    const response = await api.request("/api/jobs?view=index", {}, { DB: db });
    const visible = catalogPage.parse(await response.json());
    expect(visible.jobs.map((job) => job.id)).toEqual(["jobicy--2"]);
    expect(visible.recentlyClosedIds).toEqual(["jobicy--1"]);
  });

  it("captures partial pages, saves opaque checkpoints and honors retry-after", async () => {
    const timestamp = Date.now();
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        ...page(listing(3)),
        rejected: 1,
        nextCursor: "opaque",
      })
      .mockRejectedValueOnce(
        new SourceError("Limitado", 429, timestamp + 9_000_000),
      );
    const source = { ...jobicy, fetchPage, verify: undefined };
    expect((await syncSource(db, source, timestamp)).state).toBe("partial");
    expect(
      (await syncSource(db, source, timestamp + source.minimumIntervalMs))
        .state,
    ).toBe("failed");
    expect(fetchPage).toHaveBeenLastCalledWith("portugal", "opaque");
    expect((await syncSource(db, source, timestamp + 8_000_000)).state).toBe(
      "skipped",
    );
    expect(await getJob(db, "jobicy--3", now)).toMatchObject({
      status: "ACTIVE",
    });
  });

  it("paginates stable ordering, validates the query and only exposes read methods", async () => {
    await persistPage(db, page(listing(11), listing(12), listing(13)), now);
    const request = (path: string, init?: RequestInit) =>
      api.request(path, init, { DB: db });
    const first = await request("/api/jobs?view=index&limit=2");
    expect(first.status).toBe(200);
    expect(first.headers.get("Cache-Control")).toContain("public");
    const a = catalogPage.parse(await first.json());
    const second = await request(
      "/api/jobs?view=index&limit=2&cursor=" +
        encodeURIComponent(a.nextCursor ?? ""),
    );
    const b = catalogPage.parse(await second.json());
    expect([...a.jobs, ...b.jobs].map((job) => job.id)).toEqual([
      "jobicy--13",
      "jobicy--12",
      "jobicy--11",
    ]);
    expect(b.nextCursor).toBeNull();
    expect(
      jobSchema.parse(await (await request("/api/jobs/jobicy--12")).json())
        .title,
    ).toBe("Python Engineer");
    expect((await request("/api/jobs?limit=51")).status).toBe(400);
    expect((await request("/api/jobs?limit=2&limit=3")).status).toBe(400);
    expect((await request("/api/jobs?cursor=bad")).status).toBe(400);
    expect((await request("/api/jobs?preferences=private")).status).toBe(400);
    expect((await request("/api/sync")).status).toBe(404);
    expect((await request("/api/jobs", { method: "POST" })).status).toBe(405);
  });
});

it("orders the public index by scope before timestamp and withholds descriptions until detail", async () => {
  const local = listing(21);
  const remote = listing(22);
  await persistPage(
    db,
    page(
      {
        ...local,
        content: {
          ...local.content,
          country: "PT",
          district: "Lisboa",
          city: "Lisboa",
          geography: {
            scope: "PORTUGAL_DOMESTIC",
            applicantCountries: null,
            employerCountry: null,
            worldwide: false,
            restrictions: null,
          },
          publishedAt: "2026-11-28T12:00:00.000Z",
          descriptionExcerpt: "Excerto autorizado",
        },
      },
      remote,
    ),
    now,
  );
  const first = catalogPage.parse(
    await (
      await api.request("/api/jobs?view=index&limit=1", {}, { DB: db })
    ).json(),
  );
  expect(first.jobs[0]).toMatchObject({
    id: "jobicy--21",
    detailAvailable: true,
    descriptionExcerpt: null,
  });
  const next = new URLSearchParams({
    view: "index",
    limit: "1",
    cursor: first.nextCursor ?? "",
  });
  const second = catalogPage.parse(
    await (await api.request("/api/jobs?" + next, {}, { DB: db })).json(),
  );
  expect(second.jobs.map((job) => job.id)).toEqual(["jobicy--22"]);
  const detail = await api.request("/api/jobs/jobicy--21", {}, { DB: db });
  expect(jobSchema.parse(await detail.json()).descriptionExcerpt).toBe(
    "Excerto autorizado",
  );
});
