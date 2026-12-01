import { z } from "zod";
import { geographySchema } from "./geography";
export * from "./geography";
export * from "./experience";
export * from "./text";

export const categories = [
  "Tecnologia e IT",
  "Engenharia",
  "Saúde",
  "Educação",
  "Finanças e contabilidade",
  "Administração",
  "Marketing e comunicação",
  "Design e criatividade",
  "Comercial e vendas",
  "Recursos humanos",
  "Logística e transportes",
  "Indústria e produção",
  "Hotelaria e turismo",
  "Retalho",
  "Setor público",
  "Outras áreas",
] as const;
export const workModels = ["Remoto", "Híbrido", "Presencial"] as const;
export const experiences = [
  "Estágio",
  "Júnior",
  "Intermédio",
  "Sénior",
  "Liderança",
] as const;
export const employmentTypes = [
  "Tempo inteiro",
  "Tempo parcial",
  "Contrato",
  "Freelance",
  "Estágio",
] as const;
export const sectors = ["Público", "Privado", "Social"] as const;
export const eligibility = {
  CONFIRMED: "Portugal elegível",
  POSSIBLE: "Portugal por confirmar",
  RESTRICTED: "Fora de Portugal",
  UNKNOWN: "Âmbito não indicado",
} as const;
export const geoSchema = z.enum([
  "CONFIRMED",
  "POSSIBLE",
  "RESTRICTED",
  "UNKNOWN",
]);
export const isoDate = z.iso.datetime();
export const httpsUrl = z
  .url({ protocol: /^https$/, hostname: z.regexes.domain, normalize: true })
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Ligação HTTPS inválida.");
export const jobId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);

export const jobReference = z.object({
  sourceId: z.string().min(1).max(32),
  sourceName: z.string().min(1).max(80),
  externalId: z.string().min(1).max(128),
  url: httpsUrl,
});
export const jobSnapshot = z.object({
  id: jobId,
  title: z.string().min(1).max(180),
  companyName: z.string().min(1).max(140),
  sourceReferences: z.array(jobReference).min(1).max(20),
  sourceUrl: httpsUrl,
});

export const jobContent = jobSnapshot
  .omit({ id: true, sourceReferences: true })
  .extend({
    category: z.enum(categories).nullable(),
    sector: z.enum(sectors).nullable(),
    country: z.string().length(2).nullable(),
    district: z.string().max(80).nullable(),
    city: z.string().max(80).nullable(),
    locationLabel: z.string().max(180).nullable(),
    geographicEligibility: geoSchema,
    geography: geographySchema.optional(),
    contractType: z.string().max(80).nullable().optional(),
    salaryText: z.string().max(180).nullable().optional(),
    workModel: z.enum(workModels).nullable(),
    employmentType: z.enum(employmentTypes).nullable(),
    experienceLevel: z.enum(experiences).nullable(),
    skills: z.array(z.string().max(60)).max(30),
    salaryMin: z.number().int().nonnegative().nullable(),
    salaryMax: z.number().int().nonnegative().nullable(),
    salaryCurrency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable(),
    salaryPeriod: z.enum(["ano", "mês", "hora"]).nullable(),
    descriptionExcerpt: z.string().max(360).nullable(),
    publishedAt: isoDate.nullable(),
    expiresAt: isoDate.nullable(),
    applicationUrl: httpsUrl,
  });

export const jobSchema = jobContent.merge(jobSnapshot).extend({
  firstSeenAt: isoDate,
  lastSeenAt: isoDate,
  lastVerifiedAt: isoDate,
  status: z.enum(["ACTIVE", "EXPIRED"]),
  detailAvailable: z.boolean().optional(),
  temporaryUntil: isoDate.optional(),
});
export const catalogPage = z.object({
  jobs: z.array(jobSchema).max(500),
  nextCursor: z.string().max(256).nullable(),
  recentlyClosedIds: z.array(jobId).max(100).default([]),
});
export const sourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: httpsUrl,
  coverage: z.string(),
  status: z
    .enum([
      "ACTIVE",
      "READY_AWAITING_CREDENTIALS",
      "PENDING_PERMISSION",
      "PENDING_TECHNICAL_VERIFICATION",
      "RESTRICTED",
      "DISABLED",
      "STALE",
      "ERROR",
    ])
    .optional(),
  active: z.number().int().nonnegative().optional(),
  generatedAt: isoDate.nullable().optional(),
  cacheExpiresAt: isoDate.nullable().optional(),
  ownerAction: z.string().optional(),
  lastSuccessfulAt: isoDate.nullable(),
  lastAttemptAt: isoDate.nullable(),
  state: z.enum(["never", "success", "partial", "failed", "running"]),
  nextAttemptAt: isoDate.nullable(),
  counts: z
    .object({
      fetched: z.number().int(),
      eligible: z.number().int(),
      inserted: z.number().int(),
      duplicates: z.number().int(),
      rejected: z.number().int(),
    })
    .nullable(),
});
export const sourcesResponse = z.object({ sources: z.array(sourceSchema) });

export type Job = z.infer<typeof jobSchema>;
export type JobContent = z.infer<typeof jobContent>;
export type JobSnapshot = z.infer<typeof jobSnapshot>;
export type JobReference = z.infer<typeof jobReference>;
export type Source = z.infer<typeof sourceSchema>;
export type Counts = NonNullable<Source["counts"]>;

export const temporaryCatalog = z.object({
  jobs: z.array(jobSchema),
  expiresAt: isoDate.nullable(),
  serverTime: isoDate.optional(),
  enabled: z.boolean().optional(),
});
export const catalogStats = z.object({
  active: z.number(),
  domestic: z.number(),
  international: z.number(),
  onsite: z.number(),
  hybrid: z.number(),
  domesticRemote: z.number(),
  publicSector: z.number(),
  privateSector: z.number(),
  companies: z.number(),
  districts: z.record(z.string(), z.number()),
  categories: z.record(z.string(), z.number()),
});
export type CatalogStats = z.infer<typeof catalogStats>;

export function geographicScope(
  job: Pick<Job, "geography" | "country" | "geographicEligibility">,
) {
  return (
    job.geography?.scope ??
    (job.country === "PT" && job.geographicEligibility === "CONFIRMED"
      ? "PORTUGAL_DOMESTIC"
      : "UNKNOWN")
  );
}
export const internationalRemoteLabel =
  "Remoto internacional · Disponível em Portugal";
