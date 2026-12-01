import {
  jobContent,
  httpsUrl,
  portugueseLocationLabel,
  portugalLocation,
} from "@entrevagas/shared";
import type { JobContent } from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyExperience,
  cleanText,
  extractSkills,
  parsePublication,
} from "../../normalization/classification";
import { domesticGeography } from "../../normalization/geography";
import type { IncomingJob, JobSourceAdapter } from "../contracts";
import { getSourceJson } from "../http";

const host = "api.itjobs.pt";
const identity = {
  id: "itjobs",
  name: "ITJobs",
  url: "https://www.itjobs.pt/api/",
  coverage: "Vagas tecnológicas em Portugal.",
};
const pageSize = 25;
const place = z.object({ name: z.string() });
const itemSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string().regex(/^[a-z\d][a-z\d-]+$/),
  url: httpsUrl.nullish(),
  title: z.string().min(1),
  company: z.object({ name: z.string().min(1) }),
  country: z.string().nullish(),
  workModel: z.number().int().nullish(),
  locations: z.array(place).nullish(),
  types: z.array(place).nullish(),
  contracts: z.array(place).nullish(),
  technologies: z.array(z.union([place, z.string()])).nullish(),
  experience: z.string().nullish(),
  publishedAt: z.string().nullish(),
  expiresAt: z.string().nullish(),
  salaryMin: z.number().int().nonnegative().nullish(),
  salaryMax: z.number().int().nonnegative().nullish(),
  state: z.number().int().nullish(),
});
const reply = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  results: z.array(z.unknown()),
});
const models: Record<number, JobContent["workModel"]> = {
  0: "Presencial",
  1: "Remoto",
  2: "Híbrido",
};

export function normalizeITJobs(raw: unknown): IncomingJob | null {
  const item = itemSchema.parse(raw);
  if (
    (item.state != null && item.state !== 1) ||
    (item.country && item.country !== "PT")
  )
    return null;
  const locations = (item.locations ?? []).map((location) =>
    portugalLocation({ locality: location.name }),
  );
  if (!item.country && !locations.some((location) => location.district))
    return null;
  const uniquePlaces = [
    ...new Map(
      locations
        .filter((place) => place.district)
        .map((place) => [JSON.stringify(place), place]),
    ).values(),
  ];
  const place =
    uniquePlaces.length === 1
      ? uniquePlaces[0]
      : { district: null, city: null };
  // ITJobs listings use /oferta/{id}/{slug}; keep an explicit URL when the provider supplies one.
  const sourceUrl =
    item.url ?? `https://www.itjobs.pt/oferta/${item.id}/${item.slug}`;
  if (new URL(sourceUrl).host !== "www.itjobs.pt") return null;
  const title = cleanText(item.title, 180);
  const skills = [
    ...new Set([
      ...(item.technologies ?? []).map((skill) =>
        cleanText(typeof skill === "string" ? skill : skill.name, 60),
      ),
      ...extractSkills(title),
    ]),
  ]
    .filter(Boolean)
    .slice(0, 30);
  const salaryMin = item.salaryMin || null;
  const salaryMax = item.salaryMax || null;
  const type = item.types?.length === 1 ? item.types[0].name : null;
  const content = jobContent.parse({
    title,
    companyName: cleanText(item.company.name, 140),
    category: "Tecnologia e IT",
    sector: null,
    country: "PT",
    ...place,
    locationLabel: portugueseLocationLabel(place),
    geographicEligibility: "CONFIRMED",
    geography: domesticGeography,
    workModel: item.workModel == null ? null : (models[item.workModel] ?? null),
    employmentType:
      type === "Full Time" || type === "Full-time"
        ? "Tempo inteiro"
        : type === "Part Time" || type === "Part-time"
          ? "Tempo parcial"
          : null,
    contractType:
      item.contracts?.length === 1
        ? cleanText(item.contracts[0].name, 80)
        : null,
    experienceLevel:
      classifyExperience(item.experience ?? "") ?? classifyExperience(title),
    skills,
    salaryMin,
    salaryMax,
    salaryCurrency: salaryMin || salaryMax ? "EUR" : null,
    salaryPeriod: salaryMin || salaryMax ? "ano" : null,
    descriptionExcerpt: null,
    publishedAt: parsePublication(item.publishedAt ?? undefined),
    expiresAt: parsePublication(item.expiresAt ?? undefined),
    sourceUrl,
    applicationUrl: sourceUrl,
  });
  return {
    content,
    reference: {
      sourceId: identity.id,
      sourceName: identity.name,
      externalId: String(item.id),
      url: sourceUrl,
    },
  };
}

// The read-only key and the written redistribution permission are both still required.
export function createITJobsAdapter(apiKey: string): JobSourceAdapter {
  if (!apiKey.trim()) throw new Error("ITJOBS_API_KEY em falta");
  return {
    metadata: identity,
    compliance: "PENDING_PERMISSION",
    minimumIntervalMs: 4 * 3_600_000,
    feeds: ["portugal"],
    async fetchPage(_feed, cursor) {
      const page = cursor
        ? z
            .string()
            .regex(/^[1-9]\d{0,6}$/)
            .transform(Number)
            .parse(cursor)
        : 1;
      const url = new URL(`https://${host}/job/list.json`);
      url.search = new URLSearchParams({
        api_key: apiKey,
        limit: String(pageSize),
        page: String(page),
      }).toString();
      const response = reply.parse(await getSourceJson(url, host));
      if (response.page !== page || response.results.length > response.limit)
        throw new Error("Página ITJobs inconsistente");
      let rejected = 0;
      const jobs = response.results.flatMap((raw) => {
        try {
          const job = normalizeITJobs(raw);
          return job ? [job] : [];
        } catch {
          rejected++;
          return [];
        }
      });
      return {
        jobs,
        fetched: response.results.length,
        rejected,
        nextCursor:
          response.results.length > 0 && page * response.limit < response.total
            ? String(page + 1)
            : null,
      };
    },
  };
}
