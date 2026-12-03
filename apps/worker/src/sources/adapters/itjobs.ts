import {
  jobContent,
  httpsUrl,
  normalizeText,
  portugueseLocationLabel,
  portugalLocation,
} from "@entrevagas/shared";
import type { JobContent } from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyExperience,
  classifyRoleCategory,
  cleanText,
  extractSkills,
  parsePublication,
} from "../../normalization/classification";
import { domesticGeography } from "../../normalization/geography";
import type { IncomingJob, JobSourceAdapter } from "../contracts";
import { getSourceJson, SourceError } from "../http";

const host = "api.itjobs.pt";
const identity = {
  id: "itjobs",
  name: "ITJobs",
  url: "https://www.itjobs.pt/api/",
  coverage: "Vagas tecnológicas em Portugal.",
};
const pageSize = 25;
const place = z.object({
  name: z.string(),
  id: z.union([z.string(), z.number()]).optional(),
});
const itemSchema = z.object({
  id: z.number().int().positive(),
  slug: z
    .string()
    .regex(/^[a-z\d][a-z\d-]*$/)
    .nullish(),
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
  limit: z.number().int().positive().max(pageSize),
  results: z.array(z.unknown()).max(pageSize),
});
const detailStatus = z.union([
  z.object({
    id: z.number().int().positive(),
    state: z.number().int().nullish(),
    expiresAt: z.string().nullish(),
  }),
  z.object({ error: z.object({ message: z.string() }) }),
]);
const models: Record<number, JobContent["workModel"]> = {
  0: "Presencial",
  1: "Remoto",
  2: "Híbrido",
};

export function normalizeITJobs(raw: unknown): IncomingJob | null {
  const item = itemSchema.parse(raw);
  const country = item.country?.trim().toUpperCase();
  if ((item.state != null && item.state !== 1) || (country && country !== "PT"))
    return null;
  const locations = (item.locations ?? []).map((location) =>
    portugalLocation({ locality: location.name }),
  );
  const hasPortugueseLocation = locations.some((location) => location.district);
  const hasInternationalLocation = item.locations?.some(
    ({ id, name }) =>
      String(id) === "29" ||
      /^(international|internacional|estrangeiro)$/.test(normalizeText(name)),
  );
  if (!hasPortugueseLocation && (!country || hasInternationalLocation))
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
    item.url ??
    (item.slug ? `https://www.itjobs.pt/oferta/${item.id}/${item.slug}` : null);
  if (!sourceUrl || new URL(sourceUrl).host !== "www.itjobs.pt") return null;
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
    category: classifyRoleCategory(title) ?? "Tecnologia e IT",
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
    verificationLimit: 1,
    async fetchPage(_feed, cursor) {
      const recent = cursor?.startsWith("recent:") ?? false;
      const checkpoint = cursor
        ? z
            .string()
            .regex(/^[1-9]\d{0,6}$/)
            .transform(Number)
            .parse(recent ? cursor.slice("recent:".length) : cursor)
        : 1;
      const page = recent ? 1 : checkpoint;
      const url = new URL(`https://${host}/job/list.json`);
      url.search = new URLSearchParams({
        api_key: apiKey,
        limit: String(pageSize),
        page: String(page),
      }).toString();
      const payload = await getSourceJson(url, host);
      if (payload && typeof payload === "object" && "error" in payload) {
        const error = z
          .object({ message: z.string() })
          .safeParse(payload.error);
        if (error.success && /invalid api key/i.test(error.data.message))
          throw new SourceError("Chave de leitura ITJobs rejeitada", 403);
        throw new SourceError("A API ITJobs devolveu um erro na listagem");
      }
      const response = reply.parse(payload);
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
      // Revisit recent adverts between backfill pages so new and edited adverts
      // on the first page are refreshed before a complete rotation.
      const nextPage = recent ? checkpoint : page + 1;
      const more =
        response.results.length > 0 &&
        (nextPage - 1) * response.limit < response.total;
      return {
        jobs,
        fetched: response.results.length,
        rejected,
        nextCursor: more
          ? page === 1
            ? String(nextPage)
            : `recent:${nextPage}`
          : null,
      };
    },
    async verify(ids) {
      const id = ids[0];
      if (!id || !/^[1-9]\d{0,14}$/.test(id)) return new Map();
      const url = new URL(`https://${host}/job/get.json`);
      url.search = new URLSearchParams({ api_key: apiKey, id }).toString();
      const result = detailStatus.parse(await getSourceJson(url, host));
      if ("error" in result) {
        return new Map([
          [
            id,
            result.error.message === "Job not found." ? "closed" : "unknown",
          ],
        ]);
      }
      if (String(result.id) !== id) return new Map([[id, "unknown"]]);
      const expiresAt = parsePublication(result.expiresAt ?? undefined);
      return new Map([
        [
          id,
          (result.state != null && result.state !== 1) ||
          (expiresAt && Date.parse(expiresAt) <= Date.now())
            ? "closed"
            : "active",
        ],
      ]);
    },
  };
}
