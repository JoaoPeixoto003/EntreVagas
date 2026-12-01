import {
  categories,
  experiences,
  isoDate,
  jobId,
  jobSnapshot,
  portugalDivisions,
  sectors,
  workModels,
} from "@entrevagas/shared";
import { z } from "zod";

export const manualId = jobId.refine((value) =>
  /^manual-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:-merge-\d+)?$/.test(
    value,
  ),
);
export const manualUrl = z
  .string()
  .trim()
  .max(2048)
  .transform((value, context) => {
    try {
      const url = new URL(value);
      if (
        /^https?:$/.test(url.protocol) &&
        url.hostname &&
        !url.username &&
        !url.password
      )
        return url.href;
    } catch {
      // All invalid inputs follow the same validation path.
    }
    context.addIssue({
      code: "custom",
      message: "Usa uma ligação HTTP ou HTTPS sem credenciais.",
    });
    return z.NEVER;
  });

export const manualFields = z.object({
  title: z.string().trim().min(1).max(180),
  companyName: z.string().trim().min(1).max(140),
  url: manualUrl.nullable(),
  category: z.enum(categories).nullable(),
  sector: z.enum(sectors).nullable(),
  district: z.string().max(80),
  municipality: z.string().max(80),
  location: z.string().trim().max(180),
  workModel: z.enum(workModels).nullable(),
  contractType: z.string().trim().max(80),
  experience: z.enum(experiences).nullable(),
  skills: z.array(z.string().trim().min(1).max(60)).max(30),
  salaryMin: z.number().int().min(0).max(10_000_000).nullable(),
  salaryMax: z.number().int().min(0).max(10_000_000).nullable(),
  salaryPeriod: z.enum(["ano", "mês", "hora"]),
  deadline: z.iso.date().nullable(),
  note: z.string().max(10_000),
});

function validManual(fields: z.infer<typeof manualFields>) {
  const cities = Object.hasOwn(portugalDivisions, fields.district)
    ? portugalDivisions[fields.district]
    : undefined;
  return (
    (!fields.district || !!cities) &&
    (!fields.municipality || !!cities?.includes(fields.municipality)) &&
    (fields.salaryMin === null ||
      fields.salaryMax === null ||
      fields.salaryMin <= fields.salaryMax)
  );
}

export const manualOpportunity = manualFields
  .extend({
    id: manualId,
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .refine(validManual);

export const manualSnapshotSchema = z.object({
  id: manualId,
  title: z.string().min(1).max(180),
  companyName: z.string().min(1).max(140),
  sourceUrl: manualUrl.nullable(),
  sourceReferences: z.tuple([]),
});
const removedSnapshotSchema = z.object({
  id: jobId.refine((value) => !value.startsWith("manual-")),
  title: z.literal("Anúncio retirado"),
  companyName: z.literal("Fonte indisponível"),
  sourceUrl: z.null(),
  sourceReferences: z.tuple([]),
});
export const workspaceSnapshot = z.union([
  manualSnapshotSchema,
  removedSnapshotSchema,
  jobSnapshot.refine((job) => !job.id.startsWith("manual-")),
]);
export type WorkspaceSnapshot = z.infer<typeof workspaceSnapshot>;
export type ManualOpportunity = z.infer<typeof manualOpportunity>;
export type ManualFields = z.infer<typeof manualFields>;

export function manualSnapshot(job: ManualOpportunity): WorkspaceSnapshot {
  return {
    id: job.id,
    title: job.title,
    companyName: job.companyName,
    sourceUrl: job.url,
    sourceReferences: [],
  };
}

export function manualUrlKey(value: string) {
  const url = new URL(value);
  url.hash = "";
  return url.href;
}
