import { z } from "zod";
import { compactCatalogPage } from "@entrevagas/shared/catalog-transport";
import {
  catalogPage,
  catalogStats,
  jobSchema,
  jobId,
  sourcesResponse,
  temporaryCatalog,
} from "@entrevagas/shared";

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
  if (!response.ok)
    throw new Error(`Catálogo indisponível (HTTP ${response.status})`);
  return response.json() as Promise<unknown>;
}

export async function getCatalogPage(
  cursor: string | null,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({
    view: "compact",
    limit: cursor ? "500" : "200",
  });
  if (cursor) query.set("cursor", cursor);
  const page = await requestJson("/api/jobs?" + query, signal);
  return page && typeof page === "object" && "format" in page
    ? compactCatalogPage.parse(page)
    : catalogPage.parse(page);
}
export async function getTemporaryCatalog(signal: AbortSignal) {
  return temporaryCatalog.parse(await requestJson("/api/temporary", signal));
}
export async function getJobDetails(id: string, signal: AbortSignal) {
  return jobSchema.parse(
    await requestJson("/api/jobs/" + encodeURIComponent(id), signal),
  );
}
export async function getSourceInfo(signal: AbortSignal) {
  const [sources, stats] = await Promise.all([
    requestJson("/api/sources", signal),
    requestJson("/api/catalog", signal),
  ]);
  return {
    ...sourcesResponse.parse(sources),
    stats: catalogStats.parse(stats),
  };
}

const removalList = z.object({ ids: z.array(jobId) });
export async function getCatalogRemovals(signal?: AbortSignal) {
  return removalList.parse(await requestJson("/api/removals", signal)).ids;
}
