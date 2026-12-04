import { normalizeText, type Job } from "@entrevagas/shared";
import type { CatalogFilters } from "@entrevagas/shared/catalog-query";
import type { Cursor } from "../repositories/catalog";
import type { Bindings } from "./api";

export function publicationSources(env: Bindings) {
  return [
    env.PUBLIC_OKEMPREGO_APPROVAL?.trim() && "okemprego",
    env.PUBLIC_JOBICY_APPROVAL?.trim() && "jobicy",
    env.PUBLIC_ITJOBS_APPROVAL?.trim() &&
      publicationITJobsCutoff(env) &&
      "itjobs",
  ].filter((source): source is string => !!source);
}

export function publicationITJobsCutoff(env: Bindings, now = Date.now()) {
  const hours = Number(env.ITJOBS_ACTIVE_HOURS);
  return Number.isInteger(hours) && hours >= 4 && hours <= 8760
    ? new Date(now - hours * 3_600_000).toISOString()
    : null;
}

export function publicationBons(env: Bindings) {
  return (
    env.BONS_ENABLED !== "false" &&
    !!env.BONS_CACHE &&
    (env.PUBLICATION_PERIMETER !== "true" || !!env.PUBLIC_BONS_APPROVAL?.trim())
  );
}

export function publicJob(job: Job, sources: string[]): Job | null {
  if (!job.id.startsWith("vaga-") && !job.id.startsWith("bons-")) return null;
  const source = job.sourceReferences.find(
    (ref) => ref.url === job.sourceUrl && sources.includes(ref.sourceId),
  );
  if (!source) return null;
  const {
    id,
    title,
    companyName,
    country,
    district,
    city,
    locationLabel,
    geographicEligibility,
    geography,
    workModel,
    category,
    sector,
    contractType,
    employmentType,
    experienceLevel,
    skills,
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryPeriod,
    publishedAt,
    expiresAt,
    temporaryUntil,
    firstSeenAt,
    status,
  } = job;
  return {
    id,
    title,
    companyName,
    country,
    district,
    city,
    locationLabel,
    geographicEligibility,
    geography: geography && { ...geography, restrictions: null },
    workModel,
    category,
    sector,
    contractType,
    employmentType,
    experienceLevel,
    skills,
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryPeriod,
    publishedAt,
    expiresAt,
    temporaryUntil,
    firstSeenAt,
    status,
    lastSeenAt: firstSeenAt,
    lastVerifiedAt: firstSeenAt,
    descriptionExcerpt: null,
    sourceUrl: source.url,
    applicationUrl: source.url,
    sourceReferences: [
      {
        sourceId: source.sourceId,
        sourceName: source.sourceName,
        externalId: id,
        url: source.url,
      },
    ],
  };
}

export function bonsMatches(
  job: Job,
  filters: CatalogFilters,
  now: string,
  q?: string,
  skill?: string,
) {
  const text = normalizeText(
    [job.title, job.companyName, ...job.skills].join(" "),
  );
  const terms = normalizeText(q ?? "").match(/[\p{L}\p{N}+#]+/gu) ?? [];
  const words = text.match(/[\p{L}\p{N}+#]+/gu) ?? [];
  const inChoices = (options?: string[], value?: string | null) =>
    !options || options.includes(value ?? "unknown");
  const matches = (value: string | undefined, target?: string | null) =>
    !value || value === (target ?? "unknown");
  const salary =
    job.salaryCurrency === "EUR" && job.salaryPeriod === "ano"
      ? (job.salaryMin ?? job.salaryMax ?? -1)
      : -1;
  const stamp = Date.parse(now);
  return (
    (!q ||
      (terms.length > 0 &&
        terms.every((term) => words.some((word) => word.startsWith(term))))) &&
    (!skill ||
      normalizeText(skill)
        .split(",")
        .map((term) => term.trim())
        .filter(Boolean)
        .every((term) =>
          job.skills.some((value) => normalizeText(value) === term),
        )) &&
    (!filters.source || filters.source.includes("bonsempregos")) &&
    inChoices(filters.category, job.category) &&
    inChoices(filters.model, job.workModel) &&
    inChoices(filters.experience, job.experienceLevel) &&
    inChoices(filters.employment, job.employmentType) &&
    inChoices(filters.sector, job.sector) &&
    matches(filters.contract, job.contractType) &&
    matches(filters.district, job.district) &&
    matches(filters.city, job.city) &&
    (!filters.salary || salary >= filters.salary) &&
    (!filters.days ||
      (!!job.publishedAt &&
        Date.parse(job.publishedAt) >= stamp - filters.days * 86400000)) &&
    (!filters.deadline ||
      (!!job.expiresAt &&
        Date.parse(job.expiresAt) <= stamp + filters.deadline * 86400000)) &&
    (!job.expiresAt || job.expiresAt > now) &&
    !!job.temporaryUntil &&
    job.temporaryUntil > now
  );
}

export type PublicationCursor = {
  durable: Cursor | null;
  done: boolean;
  bonsAfter: string;
  generation: string | null;
  page: number;
  expires: number;
};

const cursorMaterial = (value: string) => new TextEncoder().encode(value);
let publicationKey: { secret: string; key: CryptoKey } | undefined;

async function cursorKey(secret: string) {
  if (publicationKey?.secret === secret) return publicationKey.key;
  const hash = await crypto.subtle.digest("SHA-256", cursorMaterial(secret));
  const key = await crypto.subtle.importKey("raw", hash, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  publicationKey = { secret, key };
  return key;
}

export async function publicationCursorCodec(secret: string, query: string) {
  const key = await cursorKey(secret);
  const additionalData = cursorMaterial(query);
  return {
    async encode(cursor: PublicationCursor) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData },
          key,
          cursorMaterial(JSON.stringify(cursor)),
        ),
      );
      return btoa(String.fromCharCode(...iv, ...encrypted));
    },
    async decode(token: string): Promise<PublicationCursor> {
      const bytes = Uint8Array.from(atob(token), (char) => char.charCodeAt(0));
      const payload = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData },
        key,
        bytes.slice(12),
      );
      const cursor = JSON.parse(
        new TextDecoder().decode(payload),
      ) as PublicationCursor;
      if (cursor.expires <= Date.now()) throw new Error("Cursor expirado");
      return cursor;
    },
  };
}
