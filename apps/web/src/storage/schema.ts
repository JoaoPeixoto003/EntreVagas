import {
  categories,
  employmentTypes,
  experiences,
  isoDate,
  jobId,
  sectors,
  workModels,
} from "@entrevagas/shared";
import { z } from "zod";
import {
  persistentJobReference,
  reusableApplicationMetadata,
} from "./job-reference";
import { manualOpportunity, workspaceSnapshot } from "./opportunity";
import { savedSearchSchema } from "./search-schema";

const tokens = z.array(z.string().trim().min(1).max(80)).max(30);
export const profileSchema = z.object({
  areas: z.array(z.enum(categories)).max(categories.length),
  roles: tokens,
  skills: tokens,
});
export const preferencesSchema = z.object({
  experience: z.enum(experiences).nullable(),
  strictExperience: z.boolean().optional(),
  location: z.string().trim().max(80),
  models: z.array(z.enum(workModels)).max(workModels.length),
  employment: z.enum(employmentTypes).nullable(),
  salary: z.number().int().min(0).max(10_000_000).nullable(),
  sectors: z.array(z.enum(sectors)).max(sectors.length),
  exclusions: tokens,
  internationalRemote: z.boolean().optional(),
});
export type Profile = z.infer<typeof profileSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;

export const defaultPreferences: Preferences = {
  experience: null,
  location: "",
  models: [],
  employment: null,
  salary: null,
  sectors: [],
  exclusions: [],
};
export const defaultProfile: Profile = { areas: [], roles: [], skills: [] };

export const jobStatuses = {
  TO_REVIEW: "Por analisar",
  IN_PROGRESS: "Em andamento",
  DISCARDED: "Descartada",
  COMPLETED: "Concluída",
} as const;
export const applicationStatuses = {
  APPLIED: "Candidatura enviada",
  SCREENING: "Contacto inicial",
  INTERVIEW: "Entrevista",
  TECHNICAL_TEST: "Avaliação técnica",
  OFFER: "Proposta recebida",
  ACCEPTED: "Aceite",
  REJECTED: "Rejeitada",
  WITHDRAWN: "Desistência",
} as const;

const jobStatus = z.enum(
  Object.keys(jobStatuses) as (keyof typeof jobStatuses)[],
);
const applicationStatus = z.enum(
  Object.keys(applicationStatuses) as (keyof typeof applicationStatuses)[],
);
export type JobStatus = z.infer<typeof jobStatus>;
export type ApplicationStatus = z.infer<typeof applicationStatus>;

export const favoriteSchema = z.object({
  jobId,
  snapshot: workspaceSnapshot.transform(persistentJobReference),
  savedAt: isoDate,
});
export const jobStateSchema = z.object({
  jobId,
  status: jobStatus,
  updatedAt: isoDate.optional(),
  snapshot: workspaceSnapshot.transform(persistentJobReference),
});
export const interviewTypes = [
  "Entrevista inicial",
  "Entrevista técnica",
  "Teste técnico",
  "Entrevista final",
  "Outra",
] as const;
export const interviewStatuses = {
  SCHEDULED: "Agendada",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
} as const;
export const interviewSchema = z.object({
  id: z.uuid(),
  at: isoDate,
  type: z.enum(interviewTypes),
  title: z.string().max(120),
  note: z.string().max(2_000),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED"]),
  updatedAt: isoDate,
});
export const followUpSchema = z.object({
  at: isoDate,
  title: z.string().trim().min(1).max(120),
  completed: z.boolean(),
});
export const applicationDetails = z.object({
  category: z.enum(categories).nullable(),
  locationLabel: z.string().max(180).nullable(),
  workModel: z.enum(workModels).nullable(),
  contractType: z.string().max(80).nullable(),
  salaryMin: z.number().int().nonnegative().nullable(),
  salaryMax: z.number().int().nonnegative().nullable(),
  salaryCurrency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  salaryPeriod: z.enum(["ano", "mês", "hora"]).nullable(),
});

export const applicationFields = z.object({
  status: applicationStatus,
  note: z.string().max(10_000),
  interviewAt: isoDate.nullable(),
  interviews: z
    .array(interviewSchema)
    .max(50)
    .optional()
    .refine(
      (interviews) =>
        !interviews ||
        new Set(interviews.map(({ id }) => id)).size === interviews.length,
    ),
  followUp: followUpSchema.nullable().optional(),
  archived: z.boolean().optional(),
});
export const applicationSchema = applicationFields
  .extend({
    jobId,
    snapshot: workspaceSnapshot.transform(persistentJobReference),
    details: applicationDetails.optional(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .transform((item) => {
    if (!reusableApplicationMetadata(item.snapshot)) delete item.details;
    return item;
  });
export const eventTypes = [
  "APPLICATION_CREATED",
  "STATUS_CHANGED",
  "NOTE_ADDED",
  "NOTE_UPDATED",
  "INTERVIEW_SCHEDULED",
  "INTERVIEW_UPDATED",
  "INTERVIEW_COMPLETED",
  "INTERVIEW_CANCELLED",
  "FOLLOW_UP_SCHEDULED",
  "FOLLOW_UP_COMPLETED",
  "APPLICATION_REOPENED",
  "APPLICATION_ARCHIVED",
] as const;
export const eventSchema = z
  .object({
    id: z.uuid(),
    jobId,
    status: applicationStatus.optional(),
    previousStatus: applicationStatus.optional(),
    type: z.enum(eventTypes).optional(),
    interviewId: z.uuid().optional(),
    scheduledAt: isoDate.optional(),
    at: isoDate,
  })
  .refine((event) => {
    if (!event.type || event.type === "APPLICATION_CREATED")
      return !!event.status;
    return (
      event.type !== "STATUS_CHANGED" ||
      (!!event.status && !!event.previousStatus)
    );
  });
export const deletionKinds = [
  "favorites",
  "jobStates",
  "applications",
  "manualJobs",
  "savedSearches",
] as const;
export const deletionSchema = z.object({
  kind: z.enum(deletionKinds),
  key: jobId,
  at: isoDate,
});

export const workspaceSchema = z.object({
  profile: profileSchema.nullable(),
  preferences: preferencesSchema,
  favorites: z.array(favoriteSchema).max(10_000),
  jobStates: z.array(jobStateSchema).max(20_000),
  applications: z.array(applicationSchema).max(10_000),
  applicationEvents: z.array(eventSchema).max(40_000),
  manualJobs: z.array(manualOpportunity).max(10_000),
  savedSearches: z.array(savedSearchSchema).max(1000),
  deletions: z.array(deletionSchema).max(40_000),
});
export type Workspace = z.infer<typeof workspaceSchema>;
export type Favorite = z.infer<typeof favoriteSchema>;
export type JobState = z.infer<typeof jobStateSchema>;
export type Application = z.infer<typeof applicationSchema>;
export type ApplicationEvent = z.infer<typeof eventSchema>;
export type ApplicationFields = z.infer<typeof applicationFields>;
export type ApplicationDetails = z.infer<typeof applicationDetails>;
export type Interview = z.infer<typeof interviewSchema>;
export type Deletion = z.infer<typeof deletionSchema>;

export function closedStatus(status: ApplicationStatus) {
  return (
    status === "ACCEPTED" || status === "REJECTED" || status === "WITHDRAWN"
  );
}
export function applicationClosed(application: Application) {
  return application.archived === true || closedStatus(application.status);
}

export const backupSchema = workspaceSchema
  .extend({ version: z.literal(2), exportedAt: isoDate })
  .superRefine((value, context) => {
    const invalid = (message: string) =>
      context.addIssue({ code: "custom", message });
    const manualIds = new Set(value.manualJobs.map((item) => item.id));
    for (const group of [
      value.favorites,
      value.jobStates,
      value.applications,
    ]) {
      const keys = new Set(group.map((item) => item.jobId));
      if (
        keys.size !== group.length ||
        group.some(
          (item) =>
            item.snapshot.id !== item.jobId ||
            (item.jobId.startsWith("manual-") && !manualIds.has(item.jobId)),
        )
      ) {
        invalid("Existem referências inválidas ou repetidas.");
      }
    }
    const applications = new Set(value.applications.map((item) => item.jobId));
    if (
      new Set(value.applicationEvents.map((event) => event.id)).size !==
        value.applicationEvents.length ||
      value.applicationEvents.some((event) => !applications.has(event.jobId))
    ) {
      invalid("O histórico contém referências inválidas.");
    }
    if (
      manualIds.size !== value.manualJobs.length ||
      new Set(value.savedSearches.map(({ id }) => id)).size !==
        value.savedSearches.length ||
      new Set(value.deletions.map(({ kind, key }) => kind + ":" + key)).size !==
        value.deletions.length
    ) {
      invalid("Existem registos repetidos.");
    }
  });
export type Backup = z.infer<typeof backupSchema>;
