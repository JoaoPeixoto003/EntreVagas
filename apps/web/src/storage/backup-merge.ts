import { applicationClosed, backupSchema } from "./schema";
import type { Application, Backup, Deletion, Workspace } from "./schema";
import type { WorkspaceSnapshot } from "./opportunity";
import { manualSnapshot } from "./opportunity";
import { db, readWorkspace, writeWorkspace } from "./workspace";

type Side = "current" | "imported";
export type MergeOptions = { profile: Side; notes: Record<string, Side> };

function canonical(value: unknown) {
  return JSON.stringify(value, (_field, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(
      Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
    );
  });
}
const equivalent = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const deletionKey = ({ kind, key }: Deletion) => kind + ":" + key;
const newest = <T>(a: T, b: T, at: (item: T) => string) =>
  at(b) > at(a) ? b : a;

function mergeById<T>(
  current: T[],
  imported: T[],
  id: (item: T) => string,
  combine: (a: T, b: T) => T,
) {
  const values = new Map(current.map((item) => [id(item), item]));
  for (const item of imported) {
    const key = id(item);
    const prior = values.get(key);
    values.set(key, prior ? combine(prior, item) : item);
  }
  return values;
}

function itemKey(jobId: string, replaced: Map<string, string>) {
  return replaced.get(jobId) ?? jobId;
}

function remapManualJobs(current: Workspace, imported: Backup) {
  const ids = new Map(current.manualJobs.map((item) => [item.id, item]));
  const remapped = new Map<string, string>();
  const reserved = new Set(imported.manualJobs.map(({ id }) => id));
  for (const item of imported.manualJobs) {
    const prior = ids.get(item.id);
    if (!prior || prior.createdAt === item.createdAt) continue;
    const root = item.id.split("-merge-")[0];
    let index = 1;
    let chosen = root + "-merge-" + index;
    while (
      reserved.has(chosen) ||
      (ids.has(chosen) && ids.get(chosen)?.createdAt !== item.createdAt)
    )
      chosen = root + "-merge-" + ++index;
    remapped.set(item.id, chosen);
    ids.set(chosen, { ...item, id: chosen });
  }
  return remapped;
}

function importedReferences(
  imported: Backup,
  remapped: Map<string, string>,
): Workspace {
  const replace = <T extends { jobId: string; snapshot: WorkspaceSnapshot }>(
    item: T,
  ): T => {
    const jobId = itemKey(item.jobId, remapped);
    return jobId === item.jobId
      ? item
      : { ...item, jobId, snapshot: { ...item.snapshot, id: jobId } };
  };
  return {
    ...imported,
    manualJobs: imported.manualJobs.map((item) => ({
      ...item,
      id: itemKey(item.id, remapped),
    })),
    applications: imported.applications.map(replace),
    favorites: imported.favorites.map(replace),
    jobStates: imported.jobStates.map(replace),
    applicationEvents: imported.applicationEvents.map((event) => ({
      ...event,
      jobId: itemKey(event.jobId, remapped),
    })),
    deletions: imported.deletions.map((item) =>
      item.kind === "savedSearches"
        ? item
        : { ...item, key: itemKey(item.key, remapped) },
    ),
  };
}

type NoteConflict = {
  id: string;
  label: string;
  current: string;
  imported: string;
};
type ApplicationConflict = {
  id: string;
  current: Application;
  imported: Application;
  note: boolean;
};
type CombineOptions = {
  profile: Side;
  resolveNote: (conflict: NoteConflict) => string;
  observeApplication?: (conflict: ApplicationConflict) => void;
};

export function previewMerge(current: Workspace, imported: Backup) {
  const conflicts: ApplicationConflict[] = [];
  const notes: NoteConflict[] = [];
  const result = combine(current, imported, {
    profile: "current",
    resolveNote: (conflict) => {
      notes.push(conflict);
      return conflict.current;
    },
    observeApplication: (conflict) => conflicts.push(conflict),
  });
  const countNew = (before: string[], after: string[]) => {
    const known = new Set(before);
    return after.filter((id) => !known.has(id)).length;
  };
  return {
    conflicts,
    notes,
    applications: countNew(
      current.applications.map(({ jobId }) => jobId),
      result.applications.map(({ jobId }) => jobId),
    ),
    favorites: countNew(
      current.favorites.map(({ jobId }) => jobId),
      result.favorites.map(({ jobId }) => jobId),
    ),
    manualJobs: countNew(
      current.manualJobs.map(({ id }) => id),
      result.manualJobs.map(({ id }) => id),
    ),
    savedSearches: countNew(
      current.savedSearches.map(({ id }) => id),
      result.savedSearches.map(({ id }) => id),
    ),
    events: countNew(
      current.applicationEvents.map(({ id }) => id),
      result.applicationEvents.map(({ id }) => id),
    ),
    profileDiffers:
      !equivalent(current.profile, imported.profile) ||
      !equivalent(current.preferences, imported.preferences),
  };
}

// A conflicting variant is given a reproducible UUID-shaped key so reimporting preserves one copy.
function variantId(id: string, value: string) {
  const input = id + ":" + value;
  const hex = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35]
    .map((seed) => {
      let hash = seed;
      for (let index = 0; index < input.length; index++)
        hash = Math.imul(hash ^ input.charCodeAt(index), 0x01000193);
      return (hash >>> 0).toString(16).padStart(8, "0");
    })
    .join("");
  return (
    hex.slice(0, 8) +
    "-" +
    hex.slice(8, 12) +
    "-4" +
    hex.slice(13, 16) +
    "-8" +
    hex.slice(17, 20) +
    "-" +
    hex.slice(20)
  );
}

export function mergeData(
  current: Workspace,
  backup: Backup,
  options: MergeOptions,
): Workspace {
  return combine(current, backup, {
    profile: options.profile,
    resolveNote: ({ id, current, imported }) => {
      const choice = Object.hasOwn(options.notes, id)
        ? options.notes[id]
        : undefined;
      if (!choice)
        throw new Error("Escolhe a nota de cada registo em conflito.");
      return choice === "imported" ? imported : current;
    },
  });
}

function combine(
  current: Workspace,
  backup: Backup,
  options: CombineOptions,
): Workspace {
  function chooseNote(
    id: string,
    label: string,
    current: string,
    imported: string,
  ) {
    return current === imported
      ? current
      : options.resolveNote({ id, label, current, imported });
  }
  const incoming = importedReferences(backup, remapManualJobs(current, backup));
  const deletions = mergeById(
    current.deletions,
    incoming.deletions,
    deletionKey,
    (a, b) => newest(a, b, (item) => item.at),
  );
  const allowed = (kind: Deletion["kind"], key: string, time: string) => {
    const removed = deletions.get(kind + ":" + key);
    return !removed || removed.at < time;
  };
  const manualJobs = [
    ...mergeById(
      current.manualJobs.filter((item) =>
        allowed("manualJobs", item.id, item.updatedAt),
      ),
      incoming.manualJobs.filter((item) =>
        allowed("manualJobs", item.id, item.updatedAt),
      ),
      (item) => item.id,
      (a, b) => ({
        ...newest(a, b, (item) => item.updatedAt),
        note: chooseNote(
          a.id + "/manual",
          a.title + " · oportunidade manual",
          a.note,
          b.note,
        ),
      }),
    ).values(),
  ];
  const local = new Map(
    manualJobs.map((item) => [item.id, manualSnapshot(item)]),
  );
  const validReference = <
    T extends { jobId: string; snapshot: WorkspaceSnapshot },
  >(
    item: T,
  ) => {
    if (!item.jobId.startsWith("manual-")) return item;
    const snapshot = local.get(item.jobId);
    return snapshot && { ...item, snapshot };
  };
  const keep = <T extends { jobId: string; snapshot: WorkspaceSnapshot }>(
    kind: Deletion["kind"],
    left: T[],
    right: T[],
    at: (item: T) => string,
    combine: (a: T, b: T) => T,
  ) => {
    const valid = (items: T[]) =>
      items
        .filter((item) => allowed(kind, item.jobId, at(item)))
        .flatMap((item) => {
          const updated = validReference(item);
          return updated ? [updated] : [];
        });
    return [
      ...mergeById(
        valid(left),
        valid(right),
        (item) => item.jobId,
        combine,
      ).values(),
    ];
  };
  const favorites = keep(
    "favorites",
    current.favorites,
    incoming.favorites,
    (item) => item.savedAt,
    (a, b) => newest(a, b, (item) => item.savedAt),
  );
  const applications = keep(
    "applications",
    current.applications,
    incoming.applications,
    (item) => item.updatedAt,
    (a, b): Application => {
      const winner = newest(a, b, (item) => item.updatedAt);
      if (options.observeApplication && !equivalent(a, b))
        options.observeApplication({
          id: a.jobId,
          current: a,
          imported: b,
          note: a.note !== b.note,
        });
      const interviews = [
        ...mergeById(
          a.interviews ?? [],
          b.interviews ?? [],
          (item) => item.id,
          (x, y) => ({
            ...newest(x, y, (item) => item.updatedAt),
            note: chooseNote(
              a.jobId + "/interview/" + x.id,
              a.snapshot.title + " · " + (x.title || x.type),
              x.note,
              y.note,
            ),
          }),
        ).values(),
      ];
      return {
        ...winner,
        createdAt: a.createdAt < b.createdAt ? a.createdAt : b.createdAt,
        note: chooseNote(a.jobId, a.snapshot.title, a.note, b.note),
        ...(interviews.length ? { interviews } : {}),
      };
    },
  );
  const globalStates = new Map(
    keep(
      "jobStates",
      current.jobStates,
      incoming.jobStates,
      (item) => item.updatedAt ?? "",
      (a, b) => newest(a, b, (item) => item.updatedAt ?? ""),
    ).map((item) => [item.jobId, item]),
  );
  for (const application of applications)
    globalStates.set(application.jobId, {
      jobId: application.jobId,
      snapshot: application.snapshot,
      updatedAt: application.updatedAt,
      status: applicationClosed(application) ? "COMPLETED" : "IN_PROGRESS",
    });
  const appIds = new Set(applications.map((item) => item.jobId));
  const events = new Map(
    current.applicationEvents.map((item) => [item.id, item]),
  );
  for (const event of incoming.applicationEvents) {
    const prior = events.get(event.id);
    if (!prior || equivalent(prior, event)) events.set(event.id, event);
    else {
      const id = variantId(event.id, canonical(event));
      events.set(id, { ...event, id });
    }
  }
  const searches = new Map(
    current.savedSearches
      .filter((item) => allowed("savedSearches", item.id, item.updatedAt))
      .map((item) => [item.id, item]),
  );
  for (const item of incoming.savedSearches) {
    if (!allowed("savedSearches", item.id, item.updatedAt)) continue;
    const prior = searches.get(item.id);
    if (!prior) searches.set(item.id, item);
    else if (
      prior.name !== item.name ||
      !equivalent(prior.filters, item.filters)
    ) {
      const id = variantId(item.id, canonical([item.name, item.filters]));
      if (allowed("savedSearches", id, item.updatedAt) && !searches.has(id))
        searches.set(id, {
          ...item,
          id,
          mergedFrom: item.id,
          name: item.name.slice(0, 68) + " (importada)",
        });
    }
  }
  const configuration = options.profile === "imported" ? incoming : current;
  return {
    profile: configuration.profile,
    preferences: configuration.preferences,
    manualJobs,
    favorites,
    applications,
    savedSearches: [...searches.values()],
    jobStates: [...globalStates.values()],
    applicationEvents: [...events.values()]
      .filter(
        (item) =>
          appIds.has(item.jobId) &&
          allowed("applications", item.jobId, item.at),
      )
      .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
    deletions: [...deletions.values()],
  };
}

export async function mergeWorkspace(
  backup: Backup,
  options: MergeOptions,
  database = db,
) {
  const validated = backupSchema.parse(backup);
  return database.transaction("rw", database.tables, async () => {
    const current = await readWorkspace(database);
    const data = backupSchema.parse({
      ...mergeData(current, validated, options),
      version: 2,
      exportedAt: validated.exportedAt,
    });
    await writeWorkspace(data, database, false);
    return data;
  });
}
