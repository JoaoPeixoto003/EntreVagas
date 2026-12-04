import { jobContent, normalizeText } from "@entrevagas/shared";
import type { JobContent } from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyCategory,
  classifyExperience,
  cleanText,
  extractSkills,
  parsePublication,
} from "../../normalization/classification";
import type { IncomingJob, JobSourceAdapter } from "../contracts";
import { getSourceJson } from "../http";
import {
  displayEligibility,
  remoteGeography,
} from "../../normalization/geography";

const host = "jobicy.com";
const pageSize = 30;
const identity = {
  id: "jobicy",
  name: "Jobicy",
  url: "https://jobicy.com/",
  coverage:
    "Vagas remotas internacionais com elegibilidade explícita para Portugal.",
};

const listing = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  url: z.string().max(2048),
  jobTitle: z.string().min(1),
  companyName: z.string().min(1),
  jobIndustry: z.array(z.string()).max(25).optional(),
  jobGeo: z.string().optional(),
  jobType: z.array(z.string()).max(10).optional(),
  jobLevel: z.string().optional(),
  jobExcerpt: z.string().optional(),
  pubDate: z.string().optional(),
  annualSalaryMin: z.number().int().nonnegative().optional(),
  annualSalaryMax: z.number().int().nonnegative().optional(),
  salaryCurrency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});
const page = z.object({
  success: z.literal(true),
  jobs: z.array(z.unknown()).max(pageSize),
  nextCursor: z.string().min(1).max(4096).nullable().optional(),
});
const statuses = z.object({
  success: z.literal(true),
  jobs: z
    .array(
      z.object({
        id: z.number().int().positive(),
        status: z.enum(["active", "closed", "unknown"]),
      }),
    )
    .max(100),
});

const types: Record<string, NonNullable<JobContent["employmentType"]>> = {
  "full-time": "Tempo inteiro",
  "part-time": "Tempo parcial",
  contract: "Contrato",
  freelance: "Freelance",
  internship: "Estágio",
};

export function normalizeJobicy(raw: unknown): IncomingJob | null {
  const job = listing.safeParse(raw);
  if (!job.success) return null;
  const item = job.data;
  let url: URL;
  try {
    url = new URL(item.url);
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    url.host !== host ||
    url.username ||
    url.password ||
    !new RegExp(`^/jobs/${item.id}(?:-[a-z0-9-]+)?/?$`, "i").test(url.pathname)
  )
    return null;
  const title = cleanText(item.jobTitle, 180);
  const locationLabel = cleanText(item.jobGeo ?? "", 180) || null;
  const geography = remoteGeography(item.jobGeo ?? null);
  const industry = item.jobIndustry ?? [];
  const excerpt = cleanText(item.jobExcerpt ?? "", 360);
  const salaryMin = item.annualSalaryMin || null;
  const salaryMax = item.annualSalaryMax || null;
  const salaryCurrency =
    salaryMin || salaryMax ? (item.salaryCurrency ?? null) : null;
  const content = jobContent.safeParse({
    title,
    companyName: cleanText(item.companyName, 140),
    category: classifyCategory(title, industry),
    sector: null,
    country: null,
    district: null,
    city: null,
    locationLabel,
    geographicEligibility: displayEligibility(geography),
    geography,
    workModel: "Remoto",
    employmentType:
      item.jobType?.length === 1
        ? (types[normalizeText(item.jobType[0])] ?? null)
        : null,
    experienceLevel:
      classifyExperience(item.jobLevel ?? "") ?? classifyExperience(title),
    skills: extractSkills(
      `${title} ${excerpt} ${industry.join(" ")}`,
      industry,
    ),
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryPeriod: salaryCurrency ? "ano" : null,
    descriptionExcerpt: excerpt || null,
    publishedAt: parsePublication(item.pubDate),
    expiresAt: null,
    sourceUrl: url.href,
    applicationUrl: url.href,
  });
  if (!content.success) return null;
  return {
    content: content.data,
    reference: {
      sourceId: identity.id,
      sourceName: identity.name,
      externalId: String(item.id),
      url: url.href,
    },
  };
}

export const jobicy: JobSourceAdapter = {
  metadata: identity,
  compliance: "APPROVED_FOR_USE",
  minimumIntervalMs: 60 * 60 * 1000,
  feeds: ["portugal", "anywhere"],
  async fetchPage(feed, cursor) {
    const url = new URL("https://jobicy.com/api/jobs");
    url.searchParams.set("count", String(pageSize));
    url.searchParams.set("geo", feed);
    if (cursor) url.searchParams.set("cursor", cursor);
    const data = page.parse(await getSourceJson(url, host));
    const jobs: IncomingJob[] = [];
    let rejected = 0;
    for (const listing of data.jobs) {
      const job = normalizeJobicy(listing);
      if (!job) rejected++;
      else if (
        job.content.geography?.scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
      )
        jobs.push(job);
    }
    return {
      jobs,
      fetched: data.jobs.length,
      rejected,
      nextCursor: data.nextCursor ?? null,
    };
  },
  async verify(ids) {
    const url = new URL("https://jobicy.com/api/jobs/status");
    url.searchParams.set("ids", ids.join(","));
    const data = statuses.parse(await getSourceJson(url, host));
    const requested = new Set(ids);
    return new Map(
      data.jobs
        .filter(({ id }) => requested.has(String(id)))
        .map(({ id, status }) => [String(id), status]),
    );
  },
};

export const publicationJobicy: JobSourceAdapter = {
  ...jobicy,
  async fetchPage(feed, cursor) {
    const page = await jobicy.fetchPage(feed, cursor);
    for (const { content } of page.jobs) content.descriptionExcerpt = null;
    return page;
  },
};
