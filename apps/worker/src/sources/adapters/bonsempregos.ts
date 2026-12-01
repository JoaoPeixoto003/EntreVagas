import { jobContent, portugalLocation } from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyCategory,
  classifyExperience,
  extractSkills,
  parsePublication,
} from "../../normalization/classification";
import { domesticGeography } from "../../normalization/geography";
import type { IncomingJob } from "../contracts";

export const bonsEmpregosMetadata = {
  id: "bonsempregos",
  name: "Bons Empregos",
  url: "https://www.bonsempregos.com/",
  coverage: "Feed português com validade máxima de uma hora.",
};
export const bonsEmpregosFeed = "https://www.bonsempregos.com/jobsjson";
const text = z.string().nullish();
const listing = z.object({
  jobid: z.union([z.string().regex(/^\d+$/), z.number().int().positive()]),
  jobtitle: z.string().min(1),
  jobcompany: z.string().min(1),
  joburl: z.string(),
  jobdate: text,
  jobcat: text,
  jobloc: text,
  jobdescription: text,
  salary: z.union([z.string(), z.number()]).nullish(),
  employment_type: text,
  valid_until: text,
});
const batch = z.object({
  jobs: z.array(z.unknown()),
  total: z.number().int().nonnegative(),
  offset: z.literal(0).optional(),
});

const models = (title: string) => {
  if (/\b(híbrido|hibrido|hybrid)\b/i.test(title)) return "Híbrido";
  if (/\b(remoto|remote)\b/i.test(title)) return "Remoto";
  if (/\b(presencial|on-site)\b/i.test(title)) return "Presencial";
  return null;
};

export function normalizeBonsEmpregos(raw: unknown): IncomingJob | null {
  const item = listing.parse(raw);
  const url = new URL(item.joburl);
  if (
    url.protocol !== "https:" ||
    url.host !== "www.bonsempregos.com" ||
    !url.pathname.startsWith("/oferta-emprego/") ||
    url.username ||
    url.password
  )
    throw new Error("Ligação canónica do Bons Empregos inválida");
  const locations = (item.jobloc ?? "")
    .split(/[,;]/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (locations.length > 2) return null;
  const place = portugalLocation({
    locality: locations[0],
    district: locations[1],
  });
  const countryOnly =
    locations.length === 1 && locations[0].toLowerCase() === "portugal";
  if (!place.district && !countryOnly) return null;
  if (
    locations[1] &&
    locations[1].toLowerCase() !== "portugal" &&
    portugalLocation({ district: locations[1] }).district !== place.district
  )
    return null;
  const title = item.jobtitle;
  const content = jobContent.parse({
    title,
    companyName: item.jobcompany,
    category: classifyCategory(title, item.jobcat ? [item.jobcat] : []),
    sector: null,
    country: "PT",
    ...place,
    locationLabel: item.jobloc ?? null,
    geographicEligibility: "CONFIRMED",
    geography: domesticGeography,
    workModel: models(title),
    employmentType:
      item.employment_type === "full_time"
        ? "Tempo inteiro"
        : item.employment_type === "part_time"
          ? "Tempo parcial"
          : null,
    experienceLevel: classifyExperience(title),
    skills: extractSkills(title + " " + (item.jobcat ?? "")),
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    salaryText: item.salary != null ? String(item.salary) : null,
    descriptionExcerpt: null,
    publishedAt: parsePublication(item.jobdate ?? undefined),
    expiresAt: parsePublication(item.valid_until ?? undefined),
    sourceUrl: url.href,
    applicationUrl: url.href,
  });
  return {
    content,
    reference: {
      sourceId: bonsEmpregosMetadata.id,
      sourceName: bonsEmpregosMetadata.name,
      externalId: String(item.jobid),
      url: url.href,
    },
  };
}

export function parseBonsFeed(raw: unknown) {
  const data = batch.parse(raw);
  if (data.jobs.length !== data.total)
    throw new Error("Resposta do Bons Empregos incompleta");
  const jobs: IncomingJob[] = [];
  let rejected = 0;
  let excluded = 0;
  for (const raw of data.jobs) {
    try {
      const job = normalizeBonsEmpregos(raw);
      if (job) jobs.push(job);
      else excluded++;
    } catch {
      rejected++;
    }
  }
  return { jobs, fetched: data.total, excluded, rejected };
}

export function bonsExpiresAt(startedAt: number, ageSeconds: number) {
  return startedAt + Math.max(0, 3600 - Math.max(0, ageSeconds)) * 1_000;
}
