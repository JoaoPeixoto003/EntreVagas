import Dexie from "dexie";
import type { Table } from "dexie";
import { manualOpportunity, manualSnapshot, manualUrlKey } from "./opportunity";
import type {
  ManualFields,
  ManualOpportunity,
  WorkspaceSnapshot,
} from "./opportunity";
import { savedSearchSchema } from "./search-schema";
import type { SavedSearch, SearchFilters } from "./search-schema";
import { applicationChanges } from "./application-history";
import {
  persistentJobReference,
  redactedJobReference,
  reusableApplicationMetadata,
} from "./job-reference";
import {
  applicationFields,
  applicationDetails,
  backupSchema,
  workspaceSchema,
  closedStatus,
  defaultPreferences,
  preferencesSchema,
  profileSchema,
} from "./schema";
import type {
  Application,
  ApplicationEvent,
  ApplicationFields,
  Backup,
  ApplicationDetails,
  Deletion,
  Favorite,
  JobState,
  JobStatus,
  Preferences,
  Profile,
  Workspace,
} from "./schema";

type Configuration = {
  id: "configuration";
  profile: Profile | null;
  preferences: Preferences;
};
type Metadata = { id: "visit"; at: string };

export class WorkspaceDatabase extends Dexie {
  configuration!: Table<Configuration, string>;
  favorites!: Table<Favorite, string>;
  jobStates!: Table<JobState, string>;
  applications!: Table<Application, string>;
  applicationEvents!: Table<ApplicationEvent, string>;
  metadata!: Table<Metadata, string>;
  removedJobs!: Table<{ id: string }, string>;
  manualJobs!: Table<ManualOpportunity, string>;
  savedSearches!: Table<SavedSearch, string>;
  deletions!: Table<Deletion, [Deletion["kind"], string]>;

  constructor(name = "entrevagas") {
    super(name);
    this.version(1).stores({
      configuration: "id",
      favorites: "jobId",
      jobStates: "jobId",
      applications: "jobId",
      applicationEvents: "id,jobId",
      metadata: "id",
    });
    this.version(2).stores({
      manualJobs: "id,url",
      savedSearches: "id",
      deletions: "[kind+key]",
    });
    this.version(3).stores({ removedJobs: "id" });
  }
}

export const db = new WorkspaceDatabase();

export async function applyCatalogRemovals(ids: string[], database = db) {
  if (!ids.length) return;
  await database.transaction("rw", database.tables, async () => {
    const known = new Set(
      await database.removedJobs.toCollection().primaryKeys(),
    );
    const additions = ids.filter((id) => !known.has(id));
    if (!additions.length) return;
    await database.removedJobs.bulkPut(additions.map((id) => ({ id })));
    const redact = (item: Favorite | JobState | Application) => {
      item.snapshot = redactedJobReference(item.jobId);
      if ("details" in item) delete item.details;
    };
    await database.favorites.where("jobId").anyOf(additions).modify(redact);
    await database.jobStates.where("jobId").anyOf(additions).modify(redact);
    await database.applications.where("jobId").anyOf(additions).modify(redact);
  });
}

async function referenceForWrite(
  job: WorkspaceSnapshot,
  database: WorkspaceDatabase,
) {
  if (await database.removedJobs.get(job.id))
    return redactedJobReference(job.id);
  return persistentJobReference(job);
}

export async function readWorkspace(database = db): Promise<Workspace> {
  return database.transaction("r", database.tables, async () => {
    const [
      configuration,
      favorites,
      jobStates,
      applications,
      applicationEvents,
      manualJobs,
      savedSearches,
      deletions,
    ] = await Promise.all([
      database.configuration.get("configuration"),
      database.favorites.toArray(),
      database.jobStates.toArray(),
      database.applications.toArray(),
      database.applicationEvents.toArray(),
      database.manualJobs.toArray(),
      database.savedSearches.toArray(),
      database.deletions.toArray(),
    ]);
    return workspaceSchema.parse({
      profile: configuration?.profile ?? null,
      preferences: configuration?.preferences ?? defaultPreferences,
      favorites,
      jobStates,
      applications,
      applicationEvents,
      manualJobs,
      savedSearches,
      deletions,
    });
  });
}

export function saveProfile(
  profile: Profile,
  preferences: Preferences,
  database = db,
) {
  return database.configuration.put({
    id: "configuration",
    profile: profileSchema.parse(profile),
    preferences: preferencesSchema.parse(preferences),
  });
}

export async function setFavorite(
  job: WorkspaceSnapshot,
  saved: boolean,
  database = db,
) {
  await database.transaction(
    "rw",
    database.favorites,
    database.deletions,
    database.manualJobs,
    database.removedJobs,
    async () => {
      if (saved) {
        await checkManualReference(job, database);
        await database.favorites.put({
          jobId: job.id,
          snapshot: await referenceForWrite(job, database),
          savedAt: new Date().toISOString(),
        });
        await database.deletions.delete(["favorites", job.id]);
      } else {
        await database.favorites.delete(job.id);
        await recordDeletion("favorites", job.id, database);
      }
    },
  );
}

async function checkManualReference(
  job: WorkspaceSnapshot,
  database: WorkspaceDatabase,
) {
  if (job.id.startsWith("manual-") && !(await database.manualJobs.get(job.id)))
    throw new Error("A oportunidade já foi removida.");
}

function recordDeletion(
  kind: Deletion["kind"],
  key: string,
  database: WorkspaceDatabase,
) {
  return database.deletions.put({ kind, key, at: new Date().toISOString() });
}

async function writeJobStatus(
  job: WorkspaceSnapshot,
  status: JobStatus,
  database: WorkspaceDatabase,
) {
  if (status === "TO_REVIEW") {
    await database.jobStates.delete(job.id);
    await recordDeletion("jobStates", job.id, database);
  } else {
    await database.jobStates.put({
      jobId: job.id,
      status,
      updatedAt: new Date().toISOString(),
      snapshot: await referenceForWrite(job, database),
    });
    await database.deletions.delete(["jobStates", job.id]);
  }
}

export async function changeJobStatus(
  job: WorkspaceSnapshot,
  status: JobStatus,
  database = db,
) {
  return database.transaction(
    "rw",
    [
      database.jobStates,
      database.deletions,
      database.applications,
      database.manualJobs,
      database.removedJobs,
    ],
    async () => {
      await checkManualReference(job, database);
      if (await database.applications.get(job.id))
        return (await database.jobStates.get(job.id))?.status ?? "TO_REVIEW";
      const previous =
        (await database.jobStates.get(job.id))?.status ?? "TO_REVIEW";
      await writeJobStatus(job, status, database);
      return previous;
    },
  );
}

export async function undoJobStatus(
  job: WorkspaceSnapshot,
  expected: JobStatus,
  previous: JobStatus,
  database = db,
) {
  return database.transaction(
    "rw",
    [
      database.jobStates,
      database.deletions,
      database.applications,
      database.manualJobs,
      database.removedJobs,
    ],
    async () => {
      if (await database.applications.get(job.id)) return false;
      await checkManualReference(job, database);
      const current =
        (await database.jobStates.get(job.id))?.status ?? "TO_REVIEW";
      if (current !== expected) return false;
      await writeJobStatus(job, previous, database);
      return true;
    },
  );
}

export async function saveApplication(
  job: WorkspaceSnapshot,
  fields: ApplicationFields,
  creating: boolean,
  database = db,
  details?: ApplicationDetails,
  expectedUpdatedAt?: string,
) {
  const values = applicationFields.parse(fields);
  return database.transaction(
    "rw",
    [
      database.applications,
      database.applicationEvents,
      database.jobStates,
      database.deletions,
      database.manualJobs,
      database.removedJobs,
    ],
    async () => {
      const snapshot = await referenceForWrite(job, database);
      const previous = await database.applications.get(job.id);
      if (
        !!previous === creating ||
        (expectedUpdatedAt && previous?.updatedAt !== expectedUpdatedAt)
      )
        return false;
      await checkManualReference(job, database);
      const now = new Date(
        Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
      ).toISOString();
      await database.applications.put({
        ...previous,
        ...values,
        ...(details && reusableApplicationMetadata(snapshot)
          ? { details: applicationDetails.parse(details) }
          : {}),
        jobId: job.id,
        snapshot,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      });
      const events = applicationChanges(previous, values);
      await database.applicationEvents.bulkAdd(
        events.map((event) => ({
          ...event,
          id: crypto.randomUUID(),
          jobId: job.id,
          at: now,
        })),
      );
      await database.deletions.delete(["applications", job.id]);
      if (
        !previous ||
        previous.status !== values.status ||
        previous.archived !== values.archived
      )
        await writeJobStatus(
          job,
          values.archived || closedStatus(values.status)
            ? "COMPLETED"
            : "IN_PROGRESS",
          database,
        );
      return true;
    },
  );
}

export async function removeApplication(id: string, database = db) {
  await database.transaction(
    "rw",
    [
      database.applications,
      database.applicationEvents,
      database.jobStates,
      database.deletions,
    ],
    async () => {
      await database.applications.delete(id);
      await recordDeletion("applications", id, database);
      await database.applicationEvents.where("jobId").equals(id).delete();
      const status = (await database.jobStates.get(id))?.status;
      if (status === "COMPLETED" || status === "IN_PROGRESS") {
        await database.jobStates.delete(id);
        await recordDeletion("jobStates", id, database);
      }
    },
  );
}

export async function saveManualOpportunity(
  fields: ManualFields,
  mode: "later" | "favorite" | "application",
  original?: ManualOpportunity,
  allowDuplicate = false,
  database = db,
) {
  const now = new Date().toISOString();
  const item = manualOpportunity.parse({
    ...fields,
    id: original?.id ?? "manual-" + crypto.randomUUID(),
    createdAt: original?.createdAt ?? now,
    updatedAt: now,
  });
  return database.transaction("rw", database.tables, async () => {
    const previous = original && (await database.manualJobs.get(original.id));
    if (original && previous?.updatedAt !== original.updatedAt)
      return { state: "conflict" } as const;
    if (item.url && !allowDuplicate && item.url !== previous?.url) {
      const key = manualUrlKey(item.url);
      const duplicate = await database.manualJobs
        .filter(
          (other) =>
            other.id !== item.id &&
            !!other.url &&
            manualUrlKey(other.url) === key,
        )
        .first();
      if (duplicate) return { state: "duplicate" } as const;
    }
    await database.manualJobs.put(item);
    const snapshot = manualSnapshot(item);
    if (original) {
      await database.favorites.update(item.id, { snapshot });
      await database.jobStates.update(item.id, { snapshot });
      await database.applications.update(item.id, { snapshot });
    } else if (mode === "favorite") await setFavorite(snapshot, true, database);
    else if (mode === "application")
      await saveApplication(
        snapshot,
        {
          status: "APPLIED",
          note: "",
          interviewAt: null,
        },
        true,
        database,
      );
    return { state: "saved", item } as const;
  });
}

export async function removeManualOpportunity(id: string, database = db) {
  await database.transaction("rw", database.tables, async () => {
    await removeApplication(id, database);
    await database.favorites.delete(id);
    await recordDeletion("favorites", id, database);
    await database.jobStates.delete(id);
    await recordDeletion("jobStates", id, database);
    await database.manualJobs.delete(id);
    await recordDeletion("manualJobs", id, database);
  });
}

export function saveSearch(
  name: string,
  filters: SearchFilters,
  original?: SavedSearch,
  database = db,
) {
  const now = new Date().toISOString();
  const item = savedSearchSchema.parse({
    ...original,
    name,
    filters,
    id: original?.id ?? crypto.randomUUID(),
    createdAt: original?.createdAt ?? now,
    updatedAt: now,
  });
  return database.transaction("rw", database.savedSearches, async () => {
    if (
      original &&
      (await database.savedSearches.get(item.id))?.updatedAt !==
        original.updatedAt
    )
      throw new Error("A pesquisa já foi alterada noutra janela.");
    await database.savedSearches.put(item);
    return item;
  });
}

export async function removeSearch(id: string, database = db) {
  await database.transaction(
    "rw",
    database.savedSearches,
    database.deletions,
    async () => {
      await database.savedSearches.delete(id);
      await recordDeletion("savedSearches", id, database);
    },
  );
}

let previousVisit: Promise<string | null> | undefined;
let visitStartedAt: string | undefined;
let visitCompleted: Promise<void> | undefined;

export function markVisit() {
  visitStartedAt ??= new Date().toISOString();
  previousVisit ??= db.metadata
    .get("visit")
    .then((prior) => prior?.at ?? null)
    .catch((error) => {
      previousVisit = undefined;
      throw error;
    });
  return previousVisit;
}

export function completeVisit() {
  visitCompleted ??= markVisit()
    .then(async () => {
      const at = visitStartedAt!;
      await db.transaction("rw", db.metadata, async () => {
        const current = await db.metadata.get("visit");
        if (!current || current.at < at)
          await db.metadata.put({ id: "visit", at });
      });
    })
    .catch((error) => {
      visitCompleted = undefined;
      throw error;
    });
  return visitCompleted;
}

export const maxBackupBytes = 5 * 1024 * 1024;

export async function readBackup(
  file: File,
): Promise<Backup & { sourceVersion: 1 | 2 }> {
  if (file.size > maxBackupBytes)
    throw new Error("O ficheiro excede o limite de 5 MB.");
  let value: unknown;
  try {
    value = JSON.parse(await file.text(), (key, parsed: unknown) => {
      if (key === "__proto__" || key === "constructor" || key === "prototype")
        throw new TypeError("Chave reservada na cópia");
      return parsed;
    });
  } catch {
    throw new Error("O ficheiro não contém JSON válido.");
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("version" in value) ||
    (value.version !== 1 && value.version !== 2)
  ) {
    throw new Error("A versão da cópia de segurança não é suportada.");
  }
  const parsed = backupSchema.safeParse(
    value.version === 1
      ? {
          ...value,
          version: 2,
          manualJobs: [],
          savedSearches: [],
          deletions: [],
        }
      : value,
  );
  if (!parsed.success)
    throw new Error("A cópia contém dados inválidos ou incompletos.");
  return { ...parsed.data, sourceVersion: value.version };
}

export async function makeBackup(database = db) {
  return backupSchema.parse({
    ...(await readWorkspace(database)),
    version: 2,
    exportedAt: new Date().toISOString(),
  });
}

export async function writeWorkspace(
  data: Workspace | null,
  database: WorkspaceDatabase,
  clearVisit: boolean,
) {
  for (const table of database.tables)
    if (
      (!data || table.name !== "removedJobs") &&
      (clearVisit || table.name !== "metadata")
    )
      await table.clear();
  if (!data) return;
  await database.configuration.put({
    id: "configuration",
    profile: data.profile,
    preferences: data.preferences,
  });
  const removed = new Set(
    await database.removedJobs.toCollection().primaryKeys(),
  );
  const sanitize = <T extends { jobId: string; snapshot: WorkspaceSnapshot }>(
    row: T,
  ): T =>
    removed.has(row.jobId)
      ? { ...row, snapshot: redactedJobReference(row.jobId) }
      : row;
  await database.favorites.bulkAdd(data.favorites.map(sanitize));
  await database.jobStates.bulkAdd(data.jobStates.map(sanitize));
  await database.applications.bulkAdd(
    data.applications.map((item) => {
      const result = sanitize(item);
      if (!reusableApplicationMetadata(result.snapshot)) delete result.details;
      return result;
    }),
  );
  await database.applicationEvents.bulkAdd(data.applicationEvents);
  await database.manualJobs.bulkAdd(data.manualJobs);
  await database.savedSearches.bulkAdd(data.savedSearches);
  await database.deletions.bulkAdd(data.deletions);
}

export async function restoreWorkspace(backup: Backup | null, database = db) {
  const data = backup ? backupSchema.parse(backup) : null;
  await database.transaction("rw", database.tables, () =>
    writeWorkspace(data, database, true),
  );
  if (database === db) {
    previousVisit = undefined;
    visitStartedAt = undefined;
    visitCompleted = undefined;
  }
}
