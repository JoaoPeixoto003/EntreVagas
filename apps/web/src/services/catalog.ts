import { z } from "zod";
import {
  compactCatalogPage,
  compactFirstPageSize,
  compactNextPageSize,
} from "@entrevagas/shared/catalog-transport";
import {
  catalogPage,
  catalogStats,
  isoDate,
  jobSchema,
  jobId,
  sourcesResponse,
  temporaryCatalog,
} from "@entrevagas/shared";

export class CatalogHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly retryAfterMs: number | undefined,
  ) {
    super(`Catálogo indisponível (HTTP ${status})`);
  }
}

export async function requestJson(
  path: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(25_000);
  const origin = import.meta.env.PROD
    ? (import.meta.env.VITE_CATALOG_API_ORIGIN ?? "")
    : "";
  const response = await fetch(origin + path, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (!response.ok) {
    const header = response.headers.get("Retry-After")?.trim();
    const delay = header
      ? /^\d+$/.test(header)
        ? Number(header) * 1000
        : Date.parse(header) - Date.now()
      : NaN;
    throw new CatalogHttpError(
      response.status,
      Number.isFinite(delay)
        ? Math.min(Math.max(delay, 0), 2_147_483_647)
        : undefined,
    );
  }
  return response.json() as Promise<unknown>;
}

export async function getCatalogPage(
  cursor: string | null,
  signal: AbortSignal,
  search = "",
) {
  const query = new URLSearchParams(search);
  query.set("view", "compact");
  query.set("closures", "omit");
  query.set(
    "limit",
    String(cursor ? compactNextPageSize : compactFirstPageSize),
  );
  if (cursor) query.set("cursor", cursor);
  const page = await requestJson("/api/jobs?" + query, signal);
  return page && typeof page === "object" && "format" in page
    ? compactCatalogPage.parse(page)
    : {
        ...catalogPage.parse(page),
        temporaryUnavailable: false,
        refineRequired: false,
      };
}
export async function getTemporaryCatalog(signal: AbortSignal) {
  return temporaryCatalog.parse(await requestJson("/api/temporary", signal));
}
export async function getJobDetails(id: string, signal: AbortSignal) {
  return jobSchema.parse(
    await requestJson("/api/jobs/" + encodeURIComponent(id), signal),
  );
}
export async function getSourceStatuses(signal: AbortSignal) {
  return sourcesResponse.parse(await requestJson("/api/sources", signal))
    .sources;
}

export async function getCatalogStats(signal: AbortSignal) {
  return catalogStats.parse(await requestJson("/api/catalog", signal));
}

const totals = z.object({
  active: z.number().int().nonnegative(),
  domestic: z.number().int().nonnegative(),
  validUntil: isoDate.nullable().optional(),
});
const totalsResponse = z.union([
  z.object({ totals: totals.nullable() }),
  totals,
]);

export async function getCatalogTotals(signal: AbortSignal) {
  const response = totalsResponse.parse(
    await requestJson("/api/catalog", signal),
  );
  return "totals" in response ? response.totals : response;
}

const removalList = z.object({ ids: z.array(jobId) });
export async function getCatalogRemovals(signal?: AbortSignal) {
  return removalList.parse(await requestJson("/api/removals", signal)).ids;
}
