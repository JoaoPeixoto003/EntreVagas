import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { alpha, temporary } from "../../../../tests/fixtures/jobs";
import { defaultPreferences } from "./schema";
import {
  makeBackup,
  readBackup,
  readWorkspace,
  restoreWorkspace,
  applyCatalogRemovals,
  setFavorite,
  saveApplication,
  saveProfile,
  WorkspaceDatabase,
} from "./workspace";

it("rejects reserved JSON keys and unsafe imported navigation without touching the workspace", async () => {
  const database = new WorkspaceDatabase("security-" + crypto.randomUUID());
  try {
    await saveProfile(
      { areas: ["Engenharia"], roles: [], skills: [] },
      defaultPreferences,
      database,
    );
    const original = await makeBackup(database);
    const raw = JSON.stringify(original);
    const altered = raw.replace(
      '"version":2',
      '"version":2,"__proto__":{"unsafeFlag":true}',
    );
    await expect(
      readBackup(new File([altered], "invalid.json")),
    ).rejects.toThrow();
    expect(Object.hasOwn(Object.prototype, "unsafeFlag")).toBe(false);
    const unsafe = {
      ...original,
      favorites: [
        {
          jobId: alpha.id,
          savedAt: original.exportedAt,
          snapshot: {
            ...alpha,
            sourceUrl: "javascript:alert(1)",
          },
        },
      ],
    };
    await expect(
      readBackup(new File([JSON.stringify(unsafe)], "unsafe.json")),
    ).rejects.toThrow("inválidos");
    expect(await readWorkspace(database)).toMatchObject({
      profile: original.profile,
      favorites: [],
    });
  } finally {
    await database.delete();
  }
});

it("sanitizes older temporary metadata identified by origin, preserving authored notes and history", async () => {
  const database = new WorkspaceDatabase("retention-" + crypto.randomUUID());
  try {
    await saveApplication(
      alpha,
      { status: "APPLIED", note: "A minha nota", interviewAt: null },
      true,
      database,
    );
    const original = await makeBackup(database);
    const old = {
      ...original,
      version: 1,
      applications: original.applications.map((application) => ({
        ...application,
        snapshot: {
          ...application.snapshot,
          title: temporary.title,
          sourceUrl: temporary.sourceUrl,
          sourceReferences: [
            { ...alpha.sourceReferences[0], url: temporary.sourceUrl },
          ],
        },
      })),
    };
    const migrated = await readBackup(
      new File([JSON.stringify(old)], "old.json"),
    );
    await restoreWorkspace(migrated, database);
    const result = await makeBackup(database);
    expect(JSON.stringify(result)).not.toContain(temporary.title);
    expect(JSON.stringify(result)).not.toContain(temporary.sourceUrl);
    expect(result.applications[0].note).toBe("A minha nota");
    expect(result.applicationEvents.map(({ type }) => type)).toContain(
      "APPLICATION_CREATED",
    );
  } finally {
    await database.delete();
  }
});

it("fails closed on malformed IndexedDB records without deleting them", async () => {
  const database = new WorkspaceDatabase("storage-" + crypto.randomUUID());
  try {
    await saveApplication(
      alpha,
      { status: "APPLIED", note: "Conservar", interviewAt: null },
      true,
      database,
    );
    await database.applications.update(alpha.id, { interviewAt: "invalid" });
    await expect(readWorkspace(database)).rejects.toThrow();
    expect(await database.applications.get(alpha.id)).toMatchObject({
      note: "Conservar",
      interviewAt: "invalid",
    });
  } finally {
    await database.delete();
  }
});

it("redacts a withdrawn advert from live storage and restored backups while retaining notes and history", async () => {
  const database = new WorkspaceDatabase("sprint5-removal");
  try {
    await setFavorite(alpha, true, database);
    await saveApplication(
      alpha,
      { status: "INTERVIEW", note: "Nota local", interviewAt: null },
      true,
      database,
    );
    const previous = await makeBackup(database);
    await applyCatalogRemovals([alpha.id], database);
    await restoreWorkspace(previous, database);
    await setFavorite(alpha, true, database);
    const data = await makeBackup(database);
    expect(data.favorites[0].snapshot).toMatchObject({
      title: "Anúncio retirado",
      sourceUrl: null,
      sourceReferences: [],
    });
    expect(JSON.stringify(data)).not.toContain(alpha.sourceUrl);
    expect(data.applications[0].note).toBe("Nota local");
    expect(data.applicationEvents).toEqual(previous.applicationEvents);
  } finally {
    await database.delete();
  }
});
