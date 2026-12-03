import { DurableObject } from "cloudflare:workers";
import type { Counts, Job } from "@entrevagas/shared";
import {
  bonsEmpregosFeed,
  bonsExpiresAt,
  parseBonsFeed,
} from "../sources/adapters/bonsempregos";
import { canonicalKey, comparableJobKey } from "../deduplication/identity";
import { removedIds } from "../repositories/removals";
import { readBounded } from "../sources/http";

type Attempt = {
  at: string;
  nextAt: number;
  lastSuccess: string | null;
  error: boolean;
  counts: Counts | null;
};
export type BonsSnapshot = {
  jobs: Job[];
  expiresAt: string | null;
  attempt: Attempt | null;
};

const minimumGap = 60_000;
export const bonsCron = "*/30 * * * *";
const refreshInterval = 30 * minimumGap;

export function bonsRetryAfter(
  attempt: BonsSnapshot["attempt"],
  now = Date.now(),
) {
  const next = Math.max(now + minimumGap, attempt?.nextAt ?? 0);
  return Math.ceil(
    (Math.ceil(next / refreshInterval) * refreshInterval - now) / 1000,
  );
}

export class BonsCache extends DurableObject<{ DB: D1Database }> {
  private cache: { jobs: Job[]; until: number } | null = null;
  private refresh: Promise<void> | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;

  private async update() {
    const now = Date.now();
    const previous = await this.ctx.storage.get<Attempt>("attempt");
    if (previous && previous.nextAt > now) return;
    const at = new Date(now).toISOString();
    const attempt: Attempt = {
      at,
      nextAt: now + minimumGap,
      lastSuccess: previous?.lastSuccess ?? null,
      error: false,
      counts: null,
    };
    await this.ctx.storage.put("attempt", attempt);
    try {
      // The response and all offer fields stay in RAM. Only provider-level accounting is persisted.
      const response = await fetch(bonsEmpregosFeed, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
        cf: { cacheTtlByStatus: { "100-599": -1 } },
      });
      if (!response.ok) {
        const retry = response.headers.get("retry-after");
        if (retry) {
          const until = /^\d+$/.test(retry)
            ? now + Number(retry) * 1000
            : Date.parse(retry);
          if (Number.isFinite(until) && until <= 8.64e15)
            attempt.nextAt = Math.max(attempt.nextAt, until);
        }
        await response.body?.cancel();
        throw new Error(`Bons Empregos HTTP ${response.status}`);
      }
      const ageHeader = response.headers.get("age");
      const age =
        ageHeader === null
          ? 0
          : /^\d+$/.test(ageHeader)
            ? Number(ageHeader)
            : 3600;
      const upstreamDate = Date.parse(response.headers.get("date") ?? "");
      const dateAge = Number.isFinite(upstreamDate)
        ? Math.max(0, Math.floor((now - upstreamDate) / 1000))
        : 0;
      const until = bonsExpiresAt(now, Math.max(age, dateAge));
      if (until <= Date.now()) {
        await response.body?.cancel();
        throw new Error("Cache de origem vencida");
      }
      const page = parseBonsFeed(await readBounded(response, 16 * 1024 * 1024));
      const keys = page.jobs
        .map(({ content }) => comparableJobKey(content))
        .filter((key): key is string => key !== null);
      const { results } = await this.env.DB.prepare(
        `
        SELECT DISTINCT match_key FROM jobs j
        WHERE match_key IN (SELECT value FROM json_each(?))
          AND geo_scope='PORTUGAL_DOMESTIC' AND (expires_at IS NULL OR expires_at > ?)
          AND EXISTS (SELECT 1 FROM job_sources WHERE job_id=j.id AND status='ACTIVE')
      `,
      )
        .bind(JSON.stringify(keys), at)
        .all<{ match_key: string }>();
      const duplicated = new Set(results.map((row) => row.match_key));
      const identities = new Set<string>();
      const urls = new Set<string>();
      let duplicates = 0;
      const jobs: Job[] = [];
      const withdrawn = new Set(await removedIds(this.env.DB));
      for (const { content, reference } of page.jobs) {
        if (content.expiresAt && content.expiresAt <= at) continue;
        const key = comparableJobKey(content);
        const url = canonicalKey(reference.url);
        if (
          (key && duplicated.has(key)) ||
          identities.has(reference.externalId) ||
          urls.has(url)
        ) {
          duplicates++;
          continue;
        }
        identities.add(reference.externalId);
        urls.add(url);
        const digest = new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(reference.externalId),
          ),
        );
        const opaque = Array.from(digest, (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        const id = `bons-${opaque}`;
        if (withdrawn.has(id)) continue;
        jobs.push({
          ...content,
          id,
          sourceReferences: [reference],
          status: "ACTIVE",
          firstSeenAt: content.publishedAt ?? at,
          lastSeenAt: at,
          lastVerifiedAt: at,
          temporaryUntil: new Date(until).toISOString(),
        });
      }
      if (until <= Date.now()) throw new Error("Cache de origem vencida");
      this.cache = { jobs, until };
      clearTimeout(this.expiryTimer);
      this.expiryTimer = setTimeout(
        () => {
          if (this.cache?.until === until) this.cache = null;
        },
        Math.max(0, until - Date.now()),
      );
      attempt.lastSuccess = at;
      attempt.counts = {
        fetched: page.fetched,
        eligible: page.jobs.length,
        inserted: jobs.length,
        duplicates,
        rejected: page.rejected,
      };
    } catch (error) {
      console.info(
        JSON.stringify({
          event: "bons-refresh-failed",
          type: error instanceof Error ? error.name : "Unknown",
        }),
      );
      attempt.error = true;
    }
    await this.ctx.storage.put("attempt", attempt);
  }

  async fetch(request: Request) {
    const pathname = new URL(request.url).pathname;
    const refreshing = pathname === "/refresh" && request.method === "POST";
    if (!refreshing && (pathname !== "/catalog" || request.method !== "GET"))
      return new Response(null, { status: 405 });
    if (this.cache && this.cache.until <= Date.now()) this.cache = null;
    if (refreshing) {
      this.refresh ??= this.update().finally(() => {
        this.refresh = null;
      });
      await this.refresh;
    }
    const removed = this.cache
      ? new Set(await removedIds(this.env.DB))
      : new Set<string>();
    const attempt = (await this.ctx.storage.get<Attempt>("attempt")) ?? null;
    const currentTime = Date.now();
    if (this.cache && this.cache.until <= currentTime) this.cache = null;
    if (this.cache && removed.size)
      this.cache.jobs = this.cache.jobs.filter(({ id }) => !removed.has(id));
    const now = new Date(currentTime).toISOString();
    const snapshot: BonsSnapshot = {
      jobs:
        this.cache?.jobs.filter(
          (job) => !job.expiresAt || job.expiresAt > now,
        ) ?? [],
      expiresAt: this.cache ? new Date(this.cache.until).toISOString() : null,
      attempt,
    };
    return Response.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  }
}

export async function bonsSnapshot(
  namespace?: DurableObjectNamespace,
  refresh = false,
): Promise<BonsSnapshot> {
  const fallback: BonsSnapshot = { jobs: [], expiresAt: null, attempt: null };
  if (!namespace) return fallback;
  try {
    const stub = namespace.get(namespace.idFromName("portugal"));
    const response = await stub.fetch(
      refresh
        ? "https://bons.internal/refresh"
        : "https://bons.internal/catalog",
      { method: refresh ? "POST" : "GET" },
    );
    return response.ok ? await response.json<BonsSnapshot>() : fallback;
  } catch {
    return fallback;
  }
}
