import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { alpha, temporary } from "../../../../tests/fixtures/jobs";
import { backupSchema, defaultPreferences } from "./schema";
import type { Profile } from "./schema";
import {
  changeJobStatus,
  makeBackup,
  readBackup,
  readWorkspace,
  removeApplication,
  restoreWorkspace,
  saveApplication,
  saveProfile,
  setFavorite,
  undoJobStatus,
  WorkspaceDatabase,
} from "./workspace";

let db: WorkspaceDatabase;
const profile: Profile = {
  areas: ["Tecnologia e IT"],
  skills: ["React"],
  roles: [],
};

beforeEach(() => {
  db = new WorkspaceDatabase(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe("local workspace", () => {
  it("persists data across connections and keeps favorites independent of job status", async () => {
    await saveProfile(profile, defaultPreferences, db);
    await setFavorite(alpha, true, db);
    const previous = await changeJobStatus(alpha, "DISCARDED", db);
    expect(previous).toBe("TO_REVIEW");
    db.close();
    db = new WorkspaceDatabase(db.name);
    expect(await readWorkspace(db)).toMatchObject({
      profile,
      favorites: [{ jobId: alpha.id }],
      jobStates: [{ status: "DISCARDED", jobId: alpha.id }],
    });
    expect(await undoJobStatus(alpha, "DISCARDED", previous, db)).toBe(true);
    expect(await readWorkspace(db)).toMatchObject({
      jobStates: [],
      favorites: [{ jobId: alpha.id }],
    });
    expect(await undoJobStatus(alpha, "DISCARDED", previous, db)).toBe(false);
  });

  it("records each status change, supports reopening and removes history atomically", async () => {
    const fields = {
      status: "APPLIED",
      note: "Nota privada",
      interviewAt: null,
    } as const;
    expect(await saveApplication(alpha, fields, true, db)).toBe(true);
    expect(await saveApplication(alpha, fields, true, db)).toBe(false);
    await saveApplication(alpha, { ...fields, status: "REJECTED" }, false, db);
    expect((await readWorkspace(db)).jobStates[0].status).toBe("COMPLETED");
    await saveApplication(alpha, { ...fields, status: "INTERVIEW" }, false, db);
    await saveApplication(
      alpha,
      { ...fields, status: "INTERVIEW", note: "Atualizada" },
      false,
      db,
    );
    const data = await readWorkspace(db);
    expect(data.jobStates[0].status).toBe("IN_PROGRESS");
    expect(data.applicationEvents.map((event) => event.status)).toEqual(
      expect.arrayContaining(["APPLIED", "REJECTED", "INTERVIEW"]),
    );
    expect(data.applicationEvents).toHaveLength(6);
    expect(JSON.stringify(data.applicationEvents)).not.toContain("Atualizada");
    expect(data.applications[0].note).toBe("Atualizada");
    await removeApplication(alpha.id, db);
    expect(await readWorkspace(db)).toMatchObject({
      applications: [],
      applicationEvents: [],
      jobStates: [],
    });
  });

  it("rejects invalid backups, mismatched references and oversized files without data loss", async () => {
    await saveProfile(profile, defaultPreferences, db);
    const backup = await makeBackup(db);
    await expect(
      readBackup(new File(["{invalid"], "backup.json")),
    ).rejects.toThrow(/JSON válido/);
    await expect(
      readBackup(new File(['{"version":3}'], "backup.json")),
    ).rejects.toThrow(/versão/);
    await expect(
      readBackup(new File(['{"version":1}'], "backup.json")),
    ).rejects.toThrow(/inválidos/);
    await expect(
      readBackup(
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], "backup.json"),
      ),
    ).rejects.toThrow(/5 MB/);
    expect(
      backupSchema.safeParse({
        ...backup,
        favorites: [
          {
            jobId: "different-id",
            snapshot: alpha,
            savedAt: backup.exportedAt,
          },
        ],
      }).success,
    ).toBe(false);
    expect((await readWorkspace(db)).profile).toEqual(profile);
  });

  it("restores a valid replacement and rolls all tables back if a write fails", async () => {
    await saveProfile(profile, defaultPreferences, db);
    await setFavorite(alpha, true, db);
    await saveApplication(
      alpha,
      {
        status: "INTERVIEW",
        note: "Guardada",
        interviewAt: "2026-12-11T12:00:00.000Z",
      },
      true,
      db,
    );
    const backup = await makeBackup(db);
    await restoreWorkspace(null, db);
    expect((await readWorkspace(db)).profile).toBeNull();
    await restoreWorkspace(
      await readBackup(new File([JSON.stringify(backup)], "backup.json")),
      db,
    );
    expect(await readWorkspace(db)).toMatchObject({
      profile,
      favorites: backup.favorites,
      applications: backup.applications,
      applicationEvents: backup.applicationEvents,
    });
    const replacement = {
      ...backup,
      profile: { ...profile, roles: ["Função diferente"] },
    };
    const rejectWrite = () => {
      throw new Error("Simulação de indisponibilidade durante a escrita");
    };
    db.applicationEvents.hook("creating", rejectWrite);
    await expect(restoreWorkspace(replacement, db)).rejects.toThrow(
      /indisponibilidade/,
    );
    db.applicationEvents.hook("creating").unsubscribe(rejectWrite);
    expect(await readWorkspace(db)).toMatchObject({
      profile,
      favorites: backup.favorites,
      applications: backup.applications,
      applicationEvents: backup.applicationEvents,
    });
  });
});

it("retains Bons Empregos activity without retaining listing metadata in IndexedDB or version 2 backup", async () => {
  await setFavorite(temporary, true, db);
  await saveApplication(
    temporary,
    { status: "APPLIED", note: "Nota minha", interviewAt: null },
    true,
    db,
  );
  await saveApplication(
    temporary,
    { status: "INTERVIEW", note: "Nota minha", interviewAt: null },
    false,
    db,
  );
  const local = await readWorkspace(db);
  const exported = await makeBackup(db);
  for (const payload of [local, exported]) {
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain(temporary.title);
    expect(serialized).not.toContain("/oferta-emprego/fixture");
    expect(serialized).not.toContain("900110");
    expect(payload.applications[0]).toMatchObject({
      jobId: temporary.id,
      note: "Nota minha",
      status: "INTERVIEW",
    });
    expect(payload.applicationEvents).toHaveLength(3);
  }
  await restoreWorkspace(exported, db);
  expect((await readWorkspace(db)).applications[0].note).toBe("Nota minha");
});
