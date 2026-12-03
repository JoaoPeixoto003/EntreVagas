import { removedIds } from "../repositories/removals";
import type { ApprovalBindings } from "../sources/approved";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { encodeCatalogJob } from "@entrevagas/shared/catalog-transport";
import { geographicScope, isoDate, jobId } from "@entrevagas/shared";
import { z } from "zod";
import { getSources } from "../ingestion/sync";
import { publicCache } from "./public-cache";
import { bonsRetryAfter, bonsSnapshot } from "../ingestion/bons-cache";
import { readCatalogStatistics } from "../repositories/catalog-statistics";
import { getJob, getJobs, getRecentClosures } from "../repositories/catalog";

const paging = z
  .object({
    view: z.enum(["index", "compact"]).optional(),
    limit: z
      .string()
      .regex(/^[1-9][0-9]{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(500))
      .optional(),
    cursor: z
      .string()
      .regex(/^[A-Za-z0-9+/]+={0,2}$/)
      .max(256)
      .optional(),
  })
  .strict();
const keyset = z
  .object({
    at: isoDate,
    id: jobId,
    scope: z
      .enum(["PORTUGAL_DOMESTIC", "INTERNATIONAL_REMOTE_PT_ELIGIBLE"])
      .optional(),
  })
  .strict();
export type Bindings = ApprovalBindings & {
  DB: D1Database;
  BONS_CACHE?: DurableObjectNamespace;
  BONS_ENABLED?: "true" | "false";
  PUBLIC_CATALOG_CACHE?: "true" | "false";
  PUBLIC_WEB_ORIGIN?: string;
  PUBLIC_WEB_ONLY?: "true" | "false";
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
  if (url.pathname.length > 128 || url.search.length > 512) {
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
  if (
    address &&
    context.env.CATALOG_RATE_LIMIT &&
    url.pathname !== "/api/health"
  ) {
    const { success } = await context.env.CATALOG_RATE_LIMIT.limit({
      key: address,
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
      const enabled =
        context.env.BONS_ENABLED !== "false" && !!context.env.BONS_CACHE;
      return context.json({
        sources: await getSources(
          context.env.DB,
          enabled ? await bonsSnapshot(context.env.BONS_CACHE) : undefined,
          enabled,
          context.env,
        ),
      });
    },
  ),
);
api.get("/api/catalog", async (context) => {
  context.header("Cache-Control", "no-store");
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
    context.env.BONS_ENABLED !== "false" && !!context.env.BONS_CACHE;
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
  let cursor: z.infer<typeof keyset> | null = null;
  if (input.data.cursor) {
    try {
      cursor = keyset.parse(JSON.parse(atob(input.data.cursor)));
    } catch {
      return context.json({ error: "INVALID_CURSOR" }, 400);
    }
  }
  if (!input.data.view && cursor?.scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE")
    return context.json({ error: "INVALID_CURSOR" }, 400);
  const compact = input.data.view === "compact";
  const limit = input.data.limit ?? 25;
  return publicCache(
    context,
    context.env.PUBLIC_CATALOG_CACHE === "true" &&
      compact &&
      (limit === 500 || (!cursor && limit === 200)),
    30,
    async () => {
      const now = new Date().toISOString();
      const { jobs, next } = await getJobs(
        context.env.DB,
        limit,
        cursor,
        now,
        input.data.view ? "index" : "domestic",
      );
      const recentlyClosedIds = cursor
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
api.onError((_error, context) => {
  console.error(JSON.stringify({ event: "catalog-api-error" }));
  context.header("Cache-Control", "no-store");
  return context.json({ error: "CATALOG_UNAVAILABLE" }, 503);
});
