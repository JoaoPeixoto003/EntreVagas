import {
  jobContent,
  portugueseLocationLabel,
  portugalLocation,
} from "@entrevagas/shared";
import type { JobContent } from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyCategory,
  classifyRoleCategory,
  classifyExperience,
  cleanText,
  extractSkills,
  parsePublication,
} from "../../normalization/classification";
import { domesticGeography } from "../../normalization/geography";
import type { IncomingJob } from "../contracts";

export const okempregoDump =
  "https://www.okemprego.com/api/v1/dumps/jobs-pt.json.gz";
export const okempregoMetadata = {
  id: "okemprego",
  name: "OkEmprego",
  url: "https://www.okemprego.com/pt/",
  coverage: "Snapshot integral de anúncios ativos em Portugal.",
};
const nullableText = z.string().nullish();
const namedPlace = z.object({ name: z.string() }).nullish();
const money = z.number().int().nonnegative().nullish();
const okListing = z.object({
  id: z.uuid(),
  url: z.string(),
  country: z.literal("PT"),
  title: z.string().min(1),
  company: z.string().min(1),
  city: nullableText,
  region: nullableText,
  location: z
    .object({
      level: nullableText,
      district: namedPlace,
      municipality: namedPlace,
      region: namedPlace,
    })
    .nullish(),
  remote: nullableText,
  category: nullableText,
  industry: nullableText,
  contractType: nullableText,
  hoursType: nullableText,
  experienceLevel: nullableText,
  postedAt: nullableText,
  expiresAt: nullableText,
  validThrough: nullableText,
  sector: nullableText,
  skills: z.array(z.string()).nullish(),
  salary: z
    .object({
      min: money,
      max: money,
      currency: nullableText,
      period: nullableText,
    })
    .nullish(),
});
const snapshot = z.object({
  generatedAt: z.iso.datetime(),
  country: z.literal("PT"),
  count: z.number().int().nonnegative(),
  jobs: z.array(z.unknown()),
});

const categoryMap: Record<string, JobContent["category"]> = {
  "it-data": "Tecnologia e IT",
  finance: "Finanças e contabilidade",
  healthcare: "Saúde",
  education: "Educação",
  "retail-store": "Retalho",
  "hospitality-food": "Hotelaria e turismo",
  "sales-service": "Comercial e vendas",
  "customer-support": "Comercial e vendas",
  "machine-operator": "Indústria e produção",
  clerical: "Administração",
};
const models: Record<string, JobContent["workModel"]> = {
  full: "Remoto",
  hybrid: "Híbrido",
  onsite: "Presencial",
};
const levels: Record<string, JobContent["experienceLevel"]> = {
  junior: "Júnior",
  mid: "Intermédio",
  senior: "Sénior",
  lead: "Liderança",
};
const periods: Record<string, JobContent["salaryPeriod"]> = {
  yearly: "ano",
  annual: "ano",
  monthly: "mês",
  hourly: "hora",
};
const contracts: Record<string, string> = {
  contract: "Contrato",
  temporary: "Temporário",
  freelance: "Freelance",
  internship: "Estágio",
  apprenticeship: "Aprendizagem",
  permanent: "Sem termo",
  "fixed-term": "A termo",
};

export function normalizeOkEmprego(input: unknown): IncomingJob {
  const item = okListing.parse(input);
  const url = new URL(item.url);
  if (
    url.protocol !== "https:" ||
    url.host !== "www.okemprego.com" ||
    !url.pathname.startsWith("/pt/empregos/") ||
    url.username ||
    url.password
  )
    throw new Error("Ligação canónica do OkEmprego inválida");
  const place = portugalLocation({
    municipality: item.location?.municipality?.name,
    district: item.location?.district?.name,
    locality: item.location?.level === "district" ? null : item.city,
    region: item.region ?? item.location?.region?.name,
  });
  const title = cleanText(item.title, 180);
  const category = classifyRoleCategory(
    title,
    categoryMap[item.category ?? ""] ??
      classifyCategory("", item.industry ? [item.industry] : []) ??
      (item.category === "marketing-creative"
        ? "Marketing e comunicação"
        : null),
  );
  const skills = [
    ...new Set([
      ...(item.skills ?? [])
        .map((skill) => cleanText(skill, 60))
        .filter(Boolean),
      ...extractSkills(title),
    ]),
  ].slice(0, 30);
  const currency = item.salary?.currency?.toUpperCase();
  const [expiresAt] = [item.validThrough, item.expiresAt]
    .map((value) => parsePublication(value ?? undefined))
    .filter((value) => value !== null)
    .sort();
  const content = jobContent.parse({
    title,
    companyName: cleanText(item.company, 140),
    category,
    sector:
      { public: "Público", private: "Privado", social: "Social" }[
        item.sector as "public" | "private" | "social"
      ] ?? null,
    country: "PT",
    ...place,
    locationLabel: portugueseLocationLabel(place),
    geographicEligibility: "CONFIRMED",
    geography: domesticGeography,
    workModel: models[item.remote ?? ""] ?? null,
    employmentType:
      item.contractType === "internship"
        ? "Estágio"
        : item.contractType === "freelance"
          ? "Freelance"
          : item.hoursType === "full-time"
            ? "Tempo inteiro"
            : item.hoursType === "part-time"
              ? "Tempo parcial"
              : item.contractType === "contract"
                ? "Contrato"
                : null,
    contractType: contracts[item.contractType ?? ""] ?? null,
    experienceLevel:
      levels[item.experienceLevel ?? ""] ?? classifyExperience(title),
    skills,
    salaryMin: item.salary?.min ?? null,
    salaryMax: item.salary?.max ?? null,
    salaryCurrency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    salaryPeriod: periods[item.salary?.period ?? ""] ?? null,
    descriptionExcerpt: null,
    publishedAt: parsePublication(item.postedAt ?? undefined),
    expiresAt: expiresAt ?? null,
    sourceUrl: url.href,
    applicationUrl: url.href,
  });
  return {
    content,
    reference: {
      sourceId: okempregoMetadata.id,
      sourceName: okempregoMetadata.name,
      externalId: item.id,
      url: url.href,
    },
  };
}

export function parseOkEmpregoSnapshot(raw: unknown) {
  const data = snapshot.parse(raw);
  if (data.count !== data.jobs.length)
    throw new Error("Contagem do snapshot não corresponde ao ficheiro");
  const jobs = new Map<string, IncomingJob>();
  for (const [index, raw] of data.jobs.entries()) {
    let incoming: IncomingJob;
    try {
      incoming = normalizeOkEmprego(raw);
    } catch (error) {
      throw new Error(
        `Registo inválido no snapshot português (posição ${index + 1})`,
        { cause: error },
      );
    }
    const previous = jobs.get(incoming.reference.externalId);
    if (previous && JSON.stringify(previous) !== JSON.stringify(incoming))
      throw new Error("Identificador duplicado com conteúdo contraditório");
    jobs.set(incoming.reference.externalId, incoming);
  }
  return {
    generatedAt: data.generatedAt,
    count: data.count,
    jobs: [...jobs.values()],
  };
}
