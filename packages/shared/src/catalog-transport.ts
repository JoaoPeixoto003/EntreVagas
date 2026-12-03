import { z } from "zod";
import { catalogPage, httpsUrl, jobReference, jobSchema } from "./index";
import type { Job } from "./index";
import { portugueseLocationLabel } from "./geography";

export const compactFirstPageSize = 75;
export const compactNextPageSize = 150;

const transportRef = jobReference.extend({ url: httpsUrl.optional() });
const transportJob = jobSchema
  .omit({ descriptionExcerpt: true })
  .extend({ sourceReferences: z.array(transportRef).min(1).max(20) })
  .partial({
    applicationUrl: true,
    lastSeenAt: true,
    lastVerifiedAt: true,
    locationLabel: true,
    contractType: true,
    sector: true,
    experienceLevel: true,
    salaryText: true,
    salaryMin: true,
    salaryMax: true,
    salaryCurrency: true,
    salaryPeriod: true,
    expiresAt: true,
    publishedAt: true,
    workModel: true,
    employmentType: true,
  });
type TransportJob = z.infer<typeof transportJob>;

export function encodeCatalogJob(job: Job): TransportJob {
  const payload = {
    ...job,
    descriptionExcerpt: undefined,

    detailAvailable: job.detailAvailable || undefined,
    sourceReferences: job.sourceReferences.map((ref) => ({
      ...ref,
      url: ref.url === job.sourceUrl ? undefined : ref.url,
    })),
    applicationUrl:
      job.applicationUrl === job.sourceUrl ? undefined : job.applicationUrl,
    lastSeenAt: job.lastSeenAt === job.firstSeenAt ? undefined : job.lastSeenAt,
    lastVerifiedAt:
      job.lastVerifiedAt === job.firstSeenAt ? undefined : job.lastVerifiedAt,
    locationLabel:
      job.country === "PT" && job.locationLabel === portugueseLocationLabel(job)
        ? undefined
        : job.locationLabel,
    contractType: job.contractType ?? undefined,
    sector: job.sector ?? undefined,
    experienceLevel: job.experienceLevel ?? undefined,
    salaryText: job.salaryText ?? undefined,
    salaryMin: job.salaryMin ?? undefined,
    salaryMax: job.salaryMax ?? undefined,
    salaryCurrency: job.salaryCurrency ?? undefined,
    salaryPeriod: job.salaryPeriod ?? undefined,
    expiresAt: job.expiresAt ?? undefined,
    publishedAt: job.publishedAt ?? undefined,
    workModel: job.workModel ?? undefined,
    employmentType: job.employmentType ?? undefined,
  };
  return payload;
}

export const compactCatalogPage = catalogPage
  .extend({
    format: z.literal("compact-v1"),
    nextCursor: z.string().max(768).nullable(),
    temporaryUnavailable: z.boolean().optional(),
    refineRequired: z.boolean().optional(),
    jobs: z.array(transportJob).max(500),
  })
  .transform(
    ({
      jobs,
      nextCursor,
      recentlyClosedIds,
      temporaryUnavailable,
      refineRequired,
    }) => ({
      temporaryUnavailable,
      refineRequired,
      jobs: jobs.map((job): Job => ({
        ...job,
        descriptionExcerpt: null,
        sourceReferences: job.sourceReferences.map((ref) => ({
          ...ref,
          url: ref.url ?? job.sourceUrl,
        })),
        applicationUrl: job.applicationUrl ?? job.sourceUrl,
        lastSeenAt: job.lastSeenAt ?? job.firstSeenAt,
        lastVerifiedAt: job.lastVerifiedAt ?? job.firstSeenAt,
        locationLabel:
          job.locationLabel === undefined && job.country === "PT"
            ? portugueseLocationLabel(job)
            : (job.locationLabel ?? null),
        sector: job.sector ?? null,
        experienceLevel: job.experienceLevel ?? null,
        salaryMin: job.salaryMin ?? null,
        salaryMax: job.salaryMax ?? null,
        salaryCurrency: job.salaryCurrency ?? null,
        salaryPeriod: job.salaryPeriod ?? null,
        expiresAt: job.expiresAt ?? null,
        publishedAt: job.publishedAt ?? null,
        workModel: job.workModel ?? null,
        employmentType: job.employmentType ?? null,
      })),
      nextCursor,
      recentlyClosedIds,
    }),
  );
