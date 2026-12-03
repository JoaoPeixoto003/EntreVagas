import { readSourceCounts } from "../src/repositories/catalog-statistics";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { canonicalKey, stableId } from "../src/deduplication/identity";
import { syncSource } from "../src/ingestion/sync";
import { getJobs, persistPage } from "../src/repositories/catalog";
import { inspectRemoteOk, remoteOk } from "../src/sources/adapters/remoteok";
import { api } from "../src/routes/api";
import type { IncomingJob, SourcePage } from "../src/sources/contracts";

const now = Date.now();
const published = new Date(now - 60_000).toISOString();
const hour = 3_600_000;
const notice = {
  legal: "Please link back without nofollow and mention Remote OK.",
};
function item(id: number, location: string, title = "Backend Developer") {
  return {
    id: String(id),
    location,
    position: title,
    company: "Example Studio",
    date: published,
    url: `https://remoteok.com/remote-jobs/remote-backend-example-${id}?ref=feed`,
    apply_url: "https://example.invalid/ignore",
    description: "<p>Third party HTML with contact@example.invalid</p>",
    logo: "https://example.invalid/ignore.png",
  };
}

function fixture(rows: unknown[], headers: HeadersInit = {}) {
  return vi.fn<typeof fetch>(async () =>
    Response.json([notice, ...rows], { headers }),
  );
}

function page(...jobs: IncomingJob[]): SourcePage {
  return { jobs, fetched: jobs.length, rejected: 0, nextCursor: null };
}

describe("Remote OK", () => {
  it("uses explicit country or worldwide eligibility and keeps only factual fields", async () => {
    const fetcher = fixture(
      [
        item(100, "Portugal"),
        item(101, "Spain, Portugal"),
        item(102, "Worldwide"),
        item(103, "Europe"),
        item(104, "EMEA"),
        item(105, "US Only"),
        item(106, "Worldwide except Portugal"),
        item(107, ""),
        item(108, "Worldwide, US only"),
        item(109, "Portugal office preferred"),
        item(110, "Canada", "Senior role for PT locale"),
        {
          ...item(111, "Portugal"),
          url: "https://remoteok.com.example.invalid/remote-jobs/remote-test-111",
        },
        {
          ...item(112, "Portugal"),
          url: "https://remoteok.com/remote-jobs/remote-another-job-500",
        },
        item(100, "Portugal"),
        {
          ...item(113, "Portugal"),
          date: new Date(now - 31 * 24 * hour).toISOString(),
        },
      ],
      { age: "120" },
    );
    const result = await inspectRemoteOk(fetcher, () => now);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "https://remoteok.com/api",
      expect.objectContaining({ redirect: "manual" }),
    );
    expect(result.eligible).toBe(3);
    expect(result.page.jobs.map((job) => job.reference.externalId)).toEqual([
      "100",
      "101",
      "102",
    ]);
    const job = result.page.jobs[0];
    expect(job.content.geography).toMatchObject({
      scope: "INTERNATIONAL_REMOTE_PT_ELIGIBLE",
      applicantCountries: ["PT"],
    });
    expect(job.content).toMatchObject({
      descriptionExcerpt: null,
      geographicEligibility: "CONFIRMED",
      applicationUrl:
        "https://remoteok.com/remote-jobs/remote-backend-example-100",
      expiresAt: new Date(now + hour - 120_000).toISOString(),
    });
    expect(job.reference).toMatchObject({
      sourceName: "Remote OK",
      url: job.content.applicationUrl,
    });
    expect(JSON.stringify(job)).not.toMatch(
      /contact@example|ignore\.png|example\.invalid\/ignore/,
    );
    expect(canonicalKey(job.reference.url)).toBe(job.content.applicationUrl);
  });

  it("honours Retry-After, rejects stale or malformed responses and bounds eligible writes", async () => {
    const unavailable = vi.fn<typeof fetch>(
      async () =>
        new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
    );
    await expect(inspectRemoteOk(unavailable, () => now)).rejects.toMatchObject(
      { status: 429, retryAt: now + 120_000 },
    );
    expect(unavailable).toHaveBeenCalledTimes(1);
    await expect(
      inspectRemoteOk(
        fixture([item(700, "PT")], {
          date: new Date(now - hour).toUTCString(),
        }),
        () => now,
      ),
    ).rejects.toThrow("janela");
    await expect(
      inspectRemoteOk(
        vi.fn<typeof fetch>(async () => Response.json([item(700, "PT")])),
        () => now,
      ),
    ).rejects.toThrow();
    const rows = Array.from({ length: 30 }, (_, index) =>
      item(index + 700, "Portugal", `Developer ${index}`),
    );
    const result = await inspectRemoteOk(fixture(rows), () => now);
    expect(result.eligible).toBe(30);
    expect(result.page.jobs).toHaveLength(20);
  });

  it("keeps the normal pipeline blocked and recovers after failure without extending expiry", async () => {
    expect(await syncSource(env.DB, remoteOk, now)).toEqual({
      state: "blocked",
    });
    let time = now;
    let offline = false;
    const fetcher = vi.fn<typeof fetch>(async () =>
      offline
        ? new Response(null, { status: 503 })
        : Response.json([notice, item(309, "Portugal", "Platform Developer")]),
    );
    const adapter = {
      ...remoteOk,
      compliance: "APPROVED_FOR_USE" as const,
      fetchPage: async () => (await inspectRemoteOk(fetcher, () => time)).page,
    };
    expect(await syncSource(env.DB, adapter, time)).toMatchObject({
      state: "success",
      counts: { inserted: 1 },
    });
    expect(await syncSource(env.DB, adapter, time + 1)).toEqual({
      state: "skipped",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const id = "remoteok--309";
    expect(
      (
        await getJobs(
          env.DB,
          20,
          null,
          new Date(now + 1000).toISOString(),
          "index",
        )
      ).jobs.map((j) => j.id),
    ).toContain(id);
    time += adapter.minimumIntervalMs;
    offline = true;
    expect(await syncSource(env.DB, adapter, time)).toMatchObject({
      state: "failed",
    });
    expect(
      (
        await getJobs(env.DB, 20, null, new Date(time).toISOString(), "index")
      ).jobs.map((j) => j.id),
    ).not.toContain(id);
    time += adapter.minimumIntervalMs;
    offline = false;
    expect(await syncSource(env.DB, adapter, time)).toMatchObject({
      state: "success",
      counts: { duplicates: 1 },
    });
    expect(
      (
        await getJobs(env.DB, 20, null, new Date(time).toISOString(), "index")
      ).jobs.map((j) => j.id),
    ).toContain(id);
  });

  it("deduplicates across sources in either ingestion order and keeps related listings distinct", async () => {
    const { page: candidate } = await inspectRemoteOk(
      fixture([
        item(401, "Portugal", "Senior Platform Developer"),
        item(402, "Portugal", "Staff Backend Developer"),
      ]),
      () => now,
    );
    const [later, first] = candidate.jobs;
    const linked = (job: IncomingJob, sourceId: string): IncomingJob => {
      const url = `https://${sourceId}.example.invalid/jobs/${job.reference.externalId}`;
      const domestic = sourceId === "okemprego";
      return {
        content: {
          ...job.content,
          sourceUrl: url,
          applicationUrl: url,
          expiresAt: null,
          ...(domestic && {
            country: "PT",
            geography: {
              ...job.content.geography!,
              scope: "PORTUGAL_DOMESTIC" as const,
            },
          }),
        },
        reference: { ...job.reference, sourceId, sourceName: sourceId, url },
      };
    };
    const cleanup = new Date(now).toISOString();
    const previousCount =
      (await readSourceCounts(env.DB, cleanup)).get("remoteok") ?? 0;
    await persistPage(env.DB, page(first), cleanup);
    const jobicy = linked(first, "jobicy");
    await persistPage(env.DB, page(jobicy), cleanup);
    const portuguese = linked(later, "okemprego");
    await persistPage(env.DB, page(portuguese), cleanup);
    expect((await persistPage(env.DB, page(later), cleanup)).duplicates).toBe(
      1,
    );
    const different = {
      ...later,
      content: {
        ...later.content,
        publishedAt: new Date(now - 48 * hour).toISOString(),
      },
    };
    await persistPage(env.DB, page(different), cleanup);
    const active = await getJobs(env.DB, 20, null, cleanup, "index");
    expect(active.jobs.map((j) => j.id)).toEqual(
      expect.arrayContaining([
        stableId(jobicy.reference),
        stableId(different.reference),
        stableId(portuguese.reference),
      ]),
    );
    expect(active.jobs.map((j) => j.id)).not.toContain(
      stableId(first.reference),
    );
    const counts = await readSourceCounts(env.DB, cleanup);
    expect(counts.get("remoteok")).toBe(previousCount + 1);
    const sourceInfo = await (
      await api.request("/api/sources", {}, env)
    ).json<{ sources: { id: string; status: string }[] }>();
    expect(sourceInfo.sources.find(({ id }) => id === "remoteok")?.status).toBe(
      "PENDING_TECHNICAL_VERIFICATION",
    );
  });
});
