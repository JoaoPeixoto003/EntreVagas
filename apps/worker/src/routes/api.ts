import {
  bonsMatches,
  publicJob,
  publicationBons,
  publicationCursorCodec,
  publicationITJobsCutoff,
  publicationSources,
  type PublicationCursor,
} from "./publication";
import { catalogFilters } from "@entrevagas/shared/catalog-query";
import { removedIds } from "../repositories/removals";
import type { ApprovalBindings } from "../sources/approved";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import {
  encodeCatalogJob,
  compactFirstPageSize,
  compactNextPageSize,
} from "@entrevagas/shared/catalog-transport";
import { geographicScope, isoDate, jobId } from "@entrevagas/shared";
import { z } from "zod";
import { getSources } from "../ingestion/sync";
import { publicCache } from "./public-cache";
import { bonsRetryAfter, bonsSnapshot } from "../ingestion/bons-cache";
import {
  readCatalogStatistics,
  readPublicationTotals,
} from "../repositories/catalog-statistics";
import { getJob, getJobs, getRecentClosures } from "../repositories/catalog";

const paging = z
  .object({
    view: z.enum(["index", "compact"]).optional(),
    q: z.string().trim().min(1).max(180).optional(),
    closures: z.literal("omit").optional(),
    skill: z.string().trim().min(1).max(180).optional(),
    filters: z.string().max(1600).optional(),
    limit: z
      .string()
      .regex(/^[1-9][0-9]{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(500))
      .optional(),
    cursor: z
      .string()
      .regex(/^[A-Za-z0-9+/]+={0,2}$/)
      .max(768)
      .optional(),
  })
  .strict();
const keyset = z
  .object({
    at: isoDate,
    id: jobId,
    position: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    scope: z
      .enum(["PORTUGAL_DOMESTIC", "INTERNATIONAL_REMOTE_PT_ELIGIBLE"])
      .optional(),
  })
  .strict();
export type Bindings = ApprovalBindings & {
  DB: D1Database;
  PUBLICATION_PERIMETER?: "true";
  PUBLIC_OKEMPREGO_APPROVAL?: string;
  PUBLIC_BONS_APPROVAL?: string;
  PUBLIC_ITJOBS_APPROVAL?: string;
  PUBLIC_JOBICY_APPROVAL?: string;
  ITJOBS_ACTIVE_HOURS?: string;
  PUBLIC_CURSOR_SECRET?: string;
  BONS_CACHE?: DurableObjectNamespace;
  BONS_ENABLED?: "true" | "false";
  PUBLIC_CATALOG_CACHE?: "true" | "false";
  PUBLIC_WEB_ORIGIN?: string;
  PUBLIC_WEB_ONLY?: "true" | "false";
  CATALOG_PAUSED?: "true" | "false";
  CATALOG_RATE_LIMIT?: {
    limit(input: { key: string }): Promise<{ success: boolean }>;
  };
};
export const api = new Hono<{ Bindings: Bindings }>();

api.use(
  "*",
  secureHeaders({
    referrerPolicy: "no-referrer",
    xFrameOptions: "DENY",
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
    },
    permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
  }),
);
api.use("*", async (context, next) => {
  const origin = context.req.header("Origin");
  const cors =
    origin && origin === context.env.PUBLIC_WEB_ORIGIN ? origin : null;
  if (context.env.PUBLIC_WEB_ORIGIN)
    context.header("Vary", "Origin", { append: true });
  if (cors) context.header("Access-Control-Allow-Origin", cors);
  if (context.req.method !== "GET" && context.req.method !== "HEAD") {
    context.header("Allow", "GET, HEAD");
    context.header("Cache-Control", "no-store");
    return context.json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  const url = new URL(context.req.url);
  if (
    url.pathname.length > 128 ||
    url.search.length >
      (url.pathname === "/api/jobs" &&
      ["q", "skill", "filters"].some((key) => url.searchParams.has(key))
        ? 2800
        : url.pathname === "/api/jobs" &&
            context.env.PUBLICATION_PERIMETER === "true"
          ? 1024
          : 512)
  ) {
    context.header("Cache-Control", "no-store");
    return context.json({ error: "URI_TOO_LONG" }, 414);
  }
  if (
    (url.pathname !== "/api/jobs" && url.search) ||
    (context.req.header("Content-Length") &&
      context.req.header("Content-Length") !== "0") ||
    context.req.header("Transfer-Encoding")
  ) {
    context.header("Cache-Control", "no-store");
    return context.json({ error: "INVALID_QUERY" }, 400);
  }
  if (
    context.env.PUBLIC_WEB_ONLY === "true" &&
    url.pathname !== "/api/health" &&
    !cors
  ) {
    context.header("Cache-Control", "no-store");
    return context.json({ error: "ORIGIN_REQUIRED" }, 403);
  }
  const address = context.req.header("CF-Connecting-IP");
  if (context.env.CATALOG_PAUSED === "true" && url.pathname !== "/api/health") {
    context.header("Retry-After", "900");
    context.header("Cache-Control", "no-store");
    return context.json({ error: "CATALOG_PAUSED" }, 503);
  }
  if (
    context.env.PUBLICATION_PERIMETER === "true" &&
    url.pathname !== "/api/health" &&
    (!address ||
      !context.env.CATALOG_RATE_LIMIT ||
      (context.env.PUBLIC_CURSOR_SECRET?.length ?? 0) < 32)
  )
    return context.json({ error: "CATALOG_UNAVAILABLE" }, 503);
  if (
    address &&
    context.env.CATALOG_RATE_LIMIT &&
    url.pathname !== "/api/health"
  ) {
    const { success } = await context.env.CATALOG_RATE_LIMIT.limit({
      key:
        context.env.PUBLICATION_PERIMETER === "true"
          ? `publication:${address}`
          : address,
    });
    if (!success) {
      context.header("Retry-After", "60");
      context.header("Cache-Control", "no-store");
      return context.json({ error: "RATE_LIMITED" }, 429);
    }
  }
  await next();
  if (!context.res.ok) context.header("Cache-Control", "no-store");
  else if (!context.res.headers.has("Cache-Control"))
    context.header("Cache-Control", "public, max-age=30");
});

api.get("/api/health", (context) => context.json({ status: "ok" }));
api.get("/api/removals", async (context) => {
  context.header("Cache-Control", "no-store");
  if (context.env.PUBLICATION_PERIMETER === "true") {
    const { results } = await context.env.DB.prepare(
      `
      SELECT coalesce(i.public_id, r.job_id) AS id
      FROM catalog_removals r LEFT JOIN catalog_public_ids i ON i.job_id=r.job_id
      WHERE i.public_id IS NOT NULL OR r.job_id GLOB 'bons-*'
    `,
    ).all<{ id: string }>();
    return context.json({ ids: results.map(({ id }) => id) });
  }
  return context.json({ ids: await removedIds(context.env.DB) });
});
api.get("/api/sources", (context) =>
  publicCache(
    context,
    context.env.PUBLIC_CATALOG_CACHE === "true" &&
      context.env.BONS_ENABLED === "false",
    30,
    async () => {
      context.header("Cache-Control", "no-store");
      const enabled = publicationBons(context.env);
      const sources = await getSources(
        context.env.DB,
        enabled ? await bonsSnapshot(context.env.BONS_CACHE) : undefined,
        enabled,
        context.env,
      );
      const allowed = publicationSources(context.env);
      return context.json({
        sources:
          context.env.PUBLICATION_PERIMETER === "true"
            ? sources.filter(
                ({ id }) =>
                  allowed.includes(id) || (enabled && id === "bonsempregos"),
              )
            : sources,
      });
    },
  ),
);
api.get("/api/catalog", async (context) => {
  context.header("Cache-Control", "no-store");
  if (context.env.PUBLICATION_PERIMETER === "true") {
    const env = context.env;
    const bonsEnabled = publicationBons(env);
    const now = new Date().toISOString();
    const [durable, snapshot] = await Promise.all([
      readPublicationTotals(
        env.DB,
        now,
        publicationSources(env),
        publicationITJobsCutoff(env, Date.parse(now)),
      ),
      bonsEnabled ? bonsSnapshot(env.BONS_CACHE) : null,
    ]);
    if (!durable) return context.json({ totals: null });
    const bons = new Set<string>();
    const servedAt = new Date().toISOString();
    let validUntil = durable.validUntil;
    const validBons = snapshot?.expiresAt;
    if (validBons && validBons > servedAt) {
      if (!validUntil || validBons < validUntil) validUntil = validBons;
      for (const job of snapshot.jobs) {
        if (
          !job.temporaryUntil ||
          job.temporaryUntil <= servedAt ||
          (job.expiresAt && job.expiresAt <= servedAt) ||
          !job.id.startsWith("bons-") ||
          !job.sourceReferences.some(
            (ref) =>
              ref.sourceId === "bonsempregos" && ref.url === job.sourceUrl,
          )
        )
          continue;
        bons.add(job.id);
        if (job.temporaryUntil < validUntil) validUntil = job.temporaryUntil;
        if (job.expiresAt && job.expiresAt < validUntil)
          validUntil = job.expiresAt;
      }
    }
    return context.json({
      totals: {
        active: durable.active + bons.size,
        domestic: durable.domestic + bons.size,
        validUntil,
      },
    });
  }
  const jobs =
    context.env.BONS_ENABLED === "false"
      ? []
      : (await bonsSnapshot(context.env.BONS_CACHE)).jobs;
  return context.json(
    await readCatalogStatistics(context.env.DB, new Date().toISOString(), jobs),
  );
});
api.get("/api/temporary", async (context) => {
  context.header("Cache-Control", "no-store");
  const enabled =
    context.env.PUBLICATION_PERIMETER !== "true" &&
    publicationBons(context.env);
  const snapshot = enabled
    ? await bonsSnapshot(context.env.BONS_CACHE)
    : undefined;
  if (
    enabled &&
    (!snapshot?.expiresAt || Date.parse(snapshot.expiresAt) <= Date.now())
  ) {
    context.header(
      "Retry-After",
      String(bonsRetryAfter(snapshot?.attempt ?? null)),
    );
    context.header("Access-Control-Expose-Headers", "Retry-After");
    return context.json({ error: "TEMPORARY_SOURCE_UNAVAILABLE" }, 503);
  }
  return context.json({
    jobs: snapshot?.jobs ?? [],
    expiresAt: snapshot?.expiresAt ?? null,
    serverTime: new Date().toISOString(),
    enabled,
  });
});
api.get("/api/jobs", async (context) => {
  const query = context.req.queries();
  if (Object.values(query).some((values) => values?.length !== 1))
    return context.json({ error: "INVALID_QUERY" }, 400);
  const input = paging.safeParse(context.req.query());
  if (!input.success || (!input.data.view && (input.data.limit ?? 0) > 50))
    return context.json({ error: "INVALID_QUERY" }, 400);
  let filters: z.infer<typeof catalogFilters>;
  try {
    filters = catalogFilters.parse(
      input.data.filters ? JSON.parse(input.data.filters) : {},
    );
  } catch {
    return context.json({ error: "INVALID_FILTERS" }, 400);
  }
  if (context.env.PUBLICATION_PERIMETER === "true") {
    const env = context.env;
    context.header("Cache-Control", "private, no-store");
    if (input.data.view !== "compact" || (input.data.limit ?? 75) > 150)
      return context.json({ error: "INVALID_QUERY" }, 400);
    if (!env.PUBLIC_CURSOR_SECRET || env.PUBLIC_CURSOR_SECRET.length < 32)
      return context.json({ error: "CATALOG_UNAVAILABLE" }, 503);
    const { q, skill } = input.data;
    const sources = publicationSources(env);
    const bonsEnabled = publicationBons(env);
    const scope = { sources, itjobsCutoff: publicationITJobsCutoff(env) };
    const codec = await publicationCursorCodec(
      env.PUBLIC_CURSOR_SECRET,
      JSON.stringify([filters, q, skill, sources, bonsEnabled]),
    );
    const now = new Date().toISOString();
    const snapshot = bonsEnabled ? await bonsSnapshot(env.BONS_CACHE) : null;
    let state: PublicationCursor = {
      durable: null,
      done: !sources.length,
      bonsAfter: "",
      generation: snapshot?.expiresAt ?? null,
      page: 1,
      expires: Date.now() + 15 * 60_000,
    };
    if (input.data.cursor) {
      try {
        state = await codec.decode(input.data.cursor);
      } catch {
        return context.json({ error: "INVALID_CURSOR" }, 400);
      }
    }
    const limit = input.data.limit ?? 75;
    const bons =
      state.generation && state.generation === snapshot?.expiresAt
        ? snapshot.jobs
            .filter(
              (job) =>
                job.id > state.bonsAfter &&
                bonsMatches(job, filters, now, q, skill),
            )
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .flatMap((job) => publicJob(job, ["bonsempregos"]) ?? [])
        : [];
    const reserved = Math.min(
      bons.length,
      state.done ? limit : Math.ceil(limit / 5),
    );
    const durable = state.done
      ? { jobs: [], next: null }
      : await getJobs(
          env.DB,
          limit - reserved || 1,
          state.durable,
          now,
          "index",
          filters,
          q,
          skill,
          scope,
        );
    const servedAt = new Date().toISOString();
    const availableBons = bons.filter(
      (job) =>
        !!job.temporaryUntil &&
        job.temporaryUntil > servedAt &&
        (!job.expiresAt || job.expiresAt > servedAt),
    );
    const temporary = availableBons.slice(0, limit - durable.jobs.length);
    const jobs = [
      ...durable.jobs.flatMap((job) => publicJob(job, sources) ?? []),
      ...temporary,
    ];
    const after = temporary.at(-1)?.id ?? state.bonsAfter;
    const refineRequired =
      state.page >= 24 &&
      (!!durable.next || availableBons.length > temporary.length);
    const nextCursor =
      state.page < 24 &&
      (durable.next || availableBons.length > temporary.length)
        ? await codec.encode({
            ...state,
            durable: durable.next,
            done: !durable.next,
            bonsAfter: after,
            page: state.page + 1,
          })
        : null;
    return context.json({
      format: "compact-v1",
      jobs: jobs.map(encodeCatalogJob),
      nextCursor,
      recentlyClosedIds: [],
      temporaryUnavailable: bonsEnabled && !snapshot?.expiresAt,
      refineRequired,
    });
  }
  const { q, skill } = input.data;
  // Custom filters may contain free text. Only the canonical discovery scopes
  // are shared between users.
  const shareableSearch =
    !q &&
    !skill &&
    (input.data.filters === undefined ||
      input.data.filters === '{"domestic":true}');
  if (!shareableSearch) context.header("Cache-Control", "private, no-store");
  let cursor: z.infer<typeof keyset> | null = null;
  if (input.data.cursor) {
    try {
      cursor = keyset.parse(JSON.parse(atob(input.data.cursor)));
    } catch {
      return context.json({ error: "INVALID_CURSOR" }, 400);
    }
  }
  if (cursor && Boolean(q || skill) !== (cursor.position !== undefined))
    return context.json({ error: "INVALID_CURSOR" }, 400);
  if (
    (!input.data.view || filters.domestic) &&
    cursor?.scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
  )
    return context.json({ error: "INVALID_CURSOR" }, 400);
  const compact = input.data.view === "compact";
  const limit = input.data.limit ?? 25;
  return publicCache(
    context,
    context.env.PUBLIC_CATALOG_CACHE === "true" &&
      compact &&
      shareableSearch &&
      (limit === 500 ||
        (cursor
          ? limit === compactNextPageSize
          : limit === compactFirstPageSize || limit === 200)),
    30,
    async () => {
      const now = new Date().toISOString();
      const { jobs, next } = await getJobs(
        context.env.DB,
        limit,
        cursor,
        now,
        input.data.view ? "index" : "domestic",
        filters,
        q,
        skill,
      );
      const recentlyClosedIds =
        cursor ||
        q ||
        skill ||
        input.data.filters ||
        input.data.closures === "omit"
          ? []
          : await getRecentClosures(context.env.DB, now);
      return context.json({
        ...(compact ? { format: "compact-v1" } : {}),
        jobs: compact ? jobs.map(encodeCatalogJob) : jobs,
        nextCursor: next ? btoa(JSON.stringify(next)) : null,
        recentlyClosedIds,
      });
    },
  );
});
api.get("/api/jobs/:id", async (context) => {
  const id = jobId.safeParse(context.req.param("id"));
  if (!id.success) return context.json({ error: "INVALID_ID" }, 400);
  if (context.env.PUBLICATION_PERIMETER === "true") {
    context.header("Cache-Control", "private, no-store");
    const env = context.env;
    const sources = publicationSources(env);
    if (id.data.startsWith("bons-") && publicationBons(env)) {
      const snapshot = await bonsSnapshot(env.BONS_CACHE);
      const now = new Date().toISOString();
      const item = snapshot.jobs.find(
        (job) => job.id === id.data && bonsMatches(job, {}, now),
      );
      const projected = item && publicJob(item, ["bonsempregos"]);
      return projected
        ? context.json(projected)
        : context.json({ error: "NOT_FOUND" }, 404);
    }
    const job = await getJob(env.DB, id.data, new Date().toISOString(), {
      sources,
      itjobsCutoff: publicationITJobsCutoff(env),
    });
    if (
      !job ||
      !["PORTUGAL_DOMESTIC", "INTERNATIONAL_REMOTE_PT_ELIGIBLE"].includes(
        geographicScope(job),
      )
    )
      return context.json({ error: "NOT_FOUND" }, 404);
    if (job.status === "EXPIRED")
      return context.json({ error: "EXPIRED" }, 410);
    const projected = publicJob(job, sources);
    return projected
      ? context.json(projected)
      : context.json({ error: "NOT_FOUND" }, 404);
  }
  const job = await getJob(context.env.DB, id.data, new Date().toISOString());
  if (
    !job ||
    !["PORTUGAL_DOMESTIC", "INTERNATIONAL_REMOTE_PT_ELIGIBLE"].includes(
      geographicScope(job),
    )
  )
    return context.json({ error: "NOT_FOUND" }, 404);
  if (job.status === "EXPIRED") return context.json({ error: "EXPIRED" }, 410);
  return context.json(job);
});
api.notFound((context) => context.json({ error: "NOT_FOUND" }, 404));
api.onError((error, context) => {
  context.header("Cache-Control", "no-store");
  if (
    /\bD1_ERROR\b/i.test(error.message) &&
    /\b(quota|daily)\b/i.test(error.message)
  ) {
    console.error(JSON.stringify({ event: "catalog-quota-exceeded" }));
    context.header("Retry-After", "900");
    return context.json({ error: "CATALOG_QUOTA_EXCEEDED" }, 503);
  }
  console.error(JSON.stringify({ event: "catalog-api-error" }));
  return context.json({ error: "CATALOG_UNAVAILABLE" }, 503);
});
