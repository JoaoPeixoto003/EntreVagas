import {
  jobContent,
  portugalDivisions,
  portugalLocation,
  portugueseLocationLabel,
  httpsUrl,
  normalizeText,
} from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyCategory,
  classifyExperience,
  cleanText,
  extractSkills,
} from "../../normalization/classification";
import { domesticGeography } from "../../normalization/geography";
import type { IncomingJob, JobSourceAdapter } from "../contracts";
import { getSourceJson } from "../http";

const host = "pt.jooble.org";
const pageSize = 25;
const identity = {
  id: "jooble",
  name: "Jooble Portugal",
  url: "https://pt.jooble.org/api/about",
  coverage: "Pesquisa em Portugal.",
};
const vacancy = z.object({
  id: z.union([z.number().safe().int(), z.string().regex(/^-?\d{1,20}$/)]),
  title: z.string().min(1),
  location: z.string(),
  company: z.string().nullish(),
  link: httpsUrl,
  type: z.string().nullish(),
  salary: z.string().nullish(),
});
const reply = z.object({
  totalCount: z.number().int().nonnegative(),
  jobs: z.array(z.unknown()).max(pageSize),
});

function parseJoobleJson(text: string) {
  const parse = JSON.parse as (
    text: string,
    reviver: (
      key: string,
      value: unknown,
      context?: { source?: string },
    ) => unknown,
  ) => unknown;
  return parse(text, (key, value, context) =>
    key === "id" && typeof value === "number" && !Number.isSafeInteger(value)
      ? (context?.source ?? value)
      : value,
  );
}
const queries = [
  "administrativo",
  "enfermeiro",
  "engenheiro",
  "logística",
  "comercial",
  "professor",
  "programador",
  "hotelaria",
  "contabilidade",
  "produção",
];
const places = ["Portugal", ...Object.keys(portugalDivisions)];
const routes = places.flatMap((location, index) =>
  queries.map(
    (_, offset) =>
      [location, queries[(index + offset) % queries.length]] as const,
  ),
);

export function normalizeJooble(raw: unknown): IncomingJob | null {
  const item = vacancy.parse(raw);
  if (new URL(item.link).host !== host) return null;
  const [locality, district, ...extra] = item.location
    .split(/[,;]/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (extra.length) return null;
  const place = portugalLocation({ locality, district });
  if (
    (!place.district && normalizeText(locality ?? "") !== "portugal") ||
    (district &&
      normalizeText(district) !== "portugal" &&
      portugalLocation({ district }).district !== place.district)
  )
    return null;
  const title = cleanText(item.title, 180);
  const type = normalizeText(item.type ?? "");
  const content = jobContent.parse({
    title,
    companyName: cleanText(item.company ?? "", 140) || "Empresa por indicar",
    category: classifyCategory(title, []),
    sector: null,
    country: "PT",
    ...place,
    locationLabel: portugueseLocationLabel(place),
    geographicEligibility: "CONFIRMED",
    geography: domesticGeography,
    workModel: null,
    employmentType: /full.time|tempo inteiro/.test(type)
      ? "Tempo inteiro"
      : /part.time|tempo parcial/.test(type)
        ? "Tempo parcial"
        : null,
    experienceLevel: classifyExperience(title),
    skills: extractSkills(title),
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    salaryText: item.salary?.slice(0, 180) || null,
    // The API exposes last update, which is not the publication date.
    descriptionExcerpt: null,
    publishedAt: null,
    expiresAt: null,
    sourceUrl: item.link,
    applicationUrl: item.link,
  });
  return {
    content,
    reference: {
      sourceId: identity.id,
      sourceName: identity.name,
      externalId: String(item.id),
      url: item.link,
    },
  };
}

// Intentionally unregistered. Credentials alone do not grant catalog-retention permission.
export function createJoobleAdapter(apiKey: string): JobSourceAdapter {
  if (!apiKey.trim()) throw new Error("JOOBLE_API_KEY em falta");
  return {
    metadata: identity,
    compliance: "PENDING_PERMISSION",
    // Available for explicit, non-persistent checks. There is no scheduled Jooble sync.
    minimumIntervalMs: 3_600_000,
    feeds: routes.map((_, index) => String(index)),
    async fetchPage(feed, cursor) {
      const route = routes[Number(feed)];
      if (!route) throw new Error("Consulta Jooble inválida");
      const page = cursor
        ? z
            .string()
            .regex(/^[1-9]\d{0,6}$/)
            .transform(Number)
            .parse(cursor)
        : 1;
      const response = reply.parse(
        await getSourceJson(
          new URL(`https://${host}/api/${encodeURIComponent(apiKey)}`),
          host,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              location: route[0],
              keywords: route[1],
              page,
              ResultOnPage: pageSize,
              radius: "0",
            }),
          },
          1,
          parseJoobleJson,
        ),
      );
      let rejected = 0;
      const jobs = response.jobs.flatMap((raw) => {
        try {
          const job = normalizeJooble(raw);
          return job ? [job] : [];
        } catch {
          rejected++;
          return [];
        }
      });
      return {
        jobs,
        fetched: response.jobs.length,
        rejected,
        nextCursor:
          response.jobs.length > 0 && page * pageSize < response.totalCount
            ? String(page + 1)
            : null,
      };
    },
  };
}
