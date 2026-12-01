import { persistentJobReference } from "./job-reference";
import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, expect, it } from "vitest";
import { alpha, beta, temporary } from "../../../../tests/fixtures/jobs";
import { defaultFilters } from "../features/catalog/filters";
import { applicationsCsv, csvCell } from "../features/applications/csv";
import { manualSnapshot, manualUrl } from "./opportunity";
import type { ManualFields } from "./opportunity";
import { mergeWorkspace, previewMerge } from "./backup-merge";
import { defaultPreferences } from "./schema";
import {
  changeJobStatus,
  makeBackup,
  readBackup,
  readWorkspace,
  removeApplication,
  removeManualOpportunity,
  restoreWorkspace,
  saveApplication,
  saveManualOpportunity,
  saveProfile,
  saveSearch,
  setFavorite,
  WorkspaceDatabase,
} from "./workspace";

let local: WorkspaceDatabase;
let other: WorkspaceDatabase;
beforeEach(() => {
  local = new WorkspaceDatabase("workspace-" + crypto.randomUUID());
  other = new WorkspaceDatabase("workspace-" + crypto.randomUUID());
});
afterEach(async () => {
  await Promise.all([local.delete(), other.delete()]);
});

const sample: ManualFields = {
  title: "Assistente de logística",
  companyName: "Empresa QA",
  url: null,
  category: "Logística e transportes",
  sector: "Privado",
  district: "Porto",
  municipality: "Porto",
  location: "",
  workModel: "Híbrido",
  contractType: "Sem termo",
  experience: "Júnior",
  skills: ["Gestão de stocks"],
  salaryMin: 18000,
  salaryMax: 21000,
  salaryPeriod: "ano",
  deadline: "2026-12-31",
  note: "Nota da oportunidade",
};
const savedFilters = {
  ...defaultFilters,
  query: "Java",
  categories: ["Tecnologia e IT", "Engenharia"],
  district: "Lisboa",
  municipality: "Lisboa",
  models: ["Híbrido", "Remoto"],
  experienceLevels: ["Júnior"],
  employmentTypes: ["Estágio", "Tempo parcial"],
  sources: ["okemprego", "jobicy"],
  skill: "Java, Spring Boot",
  salary: "27000",
  days: "7",
  deadline: "30",
  match: "70",
  states: ["TO_REVIEW", "SAVED"],
  sort: "match",
} as const;

it("validates optional links, warns on duplicates and keeps stable manual references through edits and backups", async () => {
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///tmp/x",
    "https://name:secret@example.org/",
    "//example.org",
  ])
    expect(manualUrl.safeParse(value).success).toBe(false);
  expect(manualUrl.parse("http://example.org/a")).toBe("http://example.org/a");
  const result = await saveManualOpportunity(
    sample,
    "favorite",
    undefined,
    false,
    local,
  );
  if (result.state !== "saved") throw new Error(result.state);
  const item = result.item;
  expect(item.id).toMatch(/^manual-/);
  expect(manualSnapshot(item).sourceUrl).toBeNull();
  await saveApplication(
    manualSnapshot(item),
    { status: "APPLIED", note: "Escrevi isto", interviewAt: null },
    true,
    local,
  );
  const updated = await saveManualOpportunity(
    { ...sample, url: "https://example.org/post#one", title: "Revista" },
    "later",
    item,
    false,
    local,
  );
  expect(updated).toMatchObject({ state: "saved", item: { id: item.id } });
  expect(
    await saveManualOpportunity(
      { ...sample, url: "https://example.org/post#two" },
      "later",
      undefined,
      false,
      local,
    ),
  ).toEqual({ state: "duplicate" });
  expect((await readWorkspace(local)).applications[0].snapshot.title).toBe(
    "Revista",
  );
  await restoreWorkspace(await makeBackup(local), other);
  const restored = await readWorkspace(other);
  expect(restored).toMatchObject({
    manualJobs: [{ id: item.id, title: "Revista" }],
    favorites: [{ jobId: item.id, snapshot: { title: "Revista" } }],
    applications: [{ jobId: item.id, note: "Escrevi isto" }],
  });
  await removeManualOpportunity(item.id, other);
  await mergeWorkspace(
    await makeBackup(local),
    { notes: {}, profile: "current" },
    other,
  );
  expect((await readWorkspace(other)).manualJobs).toHaveLength(0);
  expect((await readWorkspace(other)).applications).toHaveLength(0);
});

it("opens a real v1 IndexedDB database and round-trips the v1 backup without resetting stored data", async () => {
  const legacy = new Dexie(local.name);
  legacy.version(1).stores({
    configuration: "id",
    favorites: "jobId",
    jobStates: "jobId",
    applications: "jobId",
    applicationEvents: "id,jobId",
    metadata: "id",
  });
  const at = "2026-11-25T13:00:00.000Z";
  const application = {
    jobId: alpha.id,
    snapshot: persistentJobReference(alpha),
    note: "Legado QA",
    status: "INTERVIEW",
    interviewAt: at,
    createdAt: at,
    updatedAt: at,
  };
  const savedEvent = {
    id: crypto.randomUUID(),
    jobId: alpha.id,
    at,
    status: "INTERVIEW",
  };
  await legacy.table("applications").add(application);
  await legacy.table("applicationEvents").add(savedEvent);
  legacy.close();
  expect(await readWorkspace(local)).toMatchObject({
    applications: [application],
    applicationEvents: [savedEvent],
    manualJobs: [],
    savedSearches: [],
  });
  expect(local.verno).toBe(3);
  const data = await readBackup(
    new File(
      [
        JSON.stringify({
          version: 1,
          exportedAt: at,
          profile: null,
          preferences: defaultPreferences,
          applications: [application],
          applicationEvents: [savedEvent],
          favorites: [],
          jobStates: [],
        }),
      ],
      "sprint3a.json",
    ),
  );
  expect(data.sourceVersion).toBe(1);
  await restoreWorkspace(data, other);
  expect((await readWorkspace(other)).applications[0]).toMatchObject({
    note: "Legado QA",
    interviewAt: at,
  });
});

it("combines versions with explicit notes and profile choices, stable search variants and original timeline", async () => {
  const currentProfile = {
    areas: ["Engenharia"],
    roles: [],
    skills: [],
  } as const;
  const incomingProfile = { areas: ["Saúde"], roles: [], skills: [] } as const;
  await saveProfile(
    {
      ...currentProfile,
      areas: [...currentProfile.areas],
      roles: [],
      skills: [],
    },
    defaultPreferences,
    local,
  );
  await saveProfile(
    {
      ...incomingProfile,
      areas: [...incomingProfile.areas],
      roles: [],
      skills: [],
    },
    defaultPreferences,
    other,
  );
  const fields = {
    status: "APPLIED",
    note: "Nota daquele espaço",
    interviewAt: null,
  } as const;
  await saveApplication(alpha, fields, true, local);
  await saveApplication(beta, fields, true, other);
  await saveApplication(
    alpha,
    { ...fields, note: "Nota da cópia" },
    true,
    other,
  );
  const search = await saveSearch(
    "Java Júnior",
    structuredClone(savedFilters) as unknown as Parameters<
      typeof saveSearch
    >[1],
    undefined,
    local,
  );
  await other.savedSearches.add({ ...search, name: "Java em Lisboa" });
  const backup = await makeBackup(other);
  const before = await readWorkspace(local);
  const preview = previewMerge(before, backup);
  expect(preview).toMatchObject({
    applications: 1,
    profileDiffers: true,
    conflicts: [{ id: alpha.id, note: true }],
  });
  await expect(
    mergeWorkspace(backup, { notes: {}, profile: "current" }, local),
  ).rejects.toThrow("Escolhe");
  expect(await readWorkspace(local)).toEqual(before);
  const choice = {
    notes: { [alpha.id]: "imported" },
    profile: "imported",
  } as const;
  await mergeWorkspace(backup, choice, local);
  const first = await readWorkspace(local);
  expect(first.profile?.areas).toEqual(["Saúde"]);
  expect(first.applications.map(({ jobId }) => jobId).sort()).toEqual(
    [alpha.id, beta.id].sort(),
  );
  expect(first.applications.find(({ jobId }) => jobId === alpha.id)?.note).toBe(
    "Nota da cópia",
  );
  expect(first.applicationEvents).toHaveLength(6);
  expect(first.savedSearches).toHaveLength(2);
  expect(
    first.savedSearches.every(
      (item) => JSON.stringify(item.filters) === JSON.stringify(search.filters),
    ),
  ).toBe(true);
  await mergeWorkspace(backup, { ...choice, notes: {} }, local);
  expect(await readWorkspace(local)).toEqual(first);
  await removeApplication(beta.id, local);
  expect(
    (await mergeWorkspace(backup, choice, local)).applications.some(
      (item) => item.jobId === beta.id,
    ),
  ).toBe(false);
});

it("remaps colliding local IDs across manual references and event history, with atomic rollback on write failure", async () => {
  const result = await saveManualOpportunity(
    sample,
    "application",
    undefined,
    false,
    local,
  );
  if (result.state !== "saved") throw new Error(result.state);
  const collision = {
    ...result.item,
    createdAt: "2025-11-30T12:00:00.000Z",
    title: "Outro cargo",
  };
  await other.manualJobs.add(collision);
  await saveApplication(
    manualSnapshot(collision),
    { status: "APPLIED", note: "", interviewAt: null },
    true,
    other,
  );
  await setFavorite(manualSnapshot(collision), true, other);
  const backup = await makeBackup(other);
  const before = await readWorkspace(local);
  const fail = () => {
    throw new Error("falha durante escrita");
  };
  local.savedSearches.hook("creating", fail);
  const savedSearch = await saveSearch(
    "Pesquisa válida",
    defaultFilters,
    undefined,
    other,
  );
  await expect(
    mergeWorkspace(
      { ...backup, savedSearches: [savedSearch] },
      { notes: {}, profile: "current" },
      local,
    ),
  ).rejects.toThrow("falha durante escrita");
  expect(await readWorkspace(local)).toEqual(before);
  local.savedSearches.hook("creating").unsubscribe(fail);
  const data = await mergeWorkspace(
    backup,
    { notes: {}, profile: "current" },
    local,
  );
  const imported = data.manualJobs.find(
    ({ title }) => title === "Outro cargo",
  )!;
  expect(imported.id).not.toBe(result.item.id);
  expect(
    data.applications.find(({ jobId }) => jobId === imported.id)?.snapshot.id,
  ).toBe(imported.id);
  expect(
    data.applicationEvents.find(({ jobId }) => jobId === imported.id)?.type,
  ).toBe("APPLICATION_CREATED");
  expect(data.favorites[0].jobId).toBe(imported.id);
  expect(
    await mergeWorkspace(backup, { notes: {}, profile: "current" }, local),
  ).toEqual(data);
});

it("exports valid UTF-8 CSV, protects formulas and omits notes, missing fields and temporary source data", async () => {
  expect(applicationsCsv([], [], false).split("\r\n")).toHaveLength(2);
  for (const value of [
    "=1+1",
    " +1",
    "－42",
    "\ttext",
    "@SUM(1)",
    "\u200b=1",
    "-7",
  ])
    expect(csvCell(value).startsWith("\"'")).toBe(true);
  expect(csvCell(-12)).toBe('"-12"');
  expect(csvCell('A; "B"\nC')).toBe('"A; ""B""\nC"');
  const result = await saveManualOpportunity(
    { ...sample, title: "Técnica de logística" },
    "application",
    undefined,
    false,
    local,
  );
  if (result.state !== "saved") throw new Error(result.state);
  await saveApplication(
    manualSnapshot(result.item),
    {
      status: "APPLIED",
      note: '=Nota QA; "texto"\ncontinua',
      interviewAt: null,
    },
    false,
    local,
  );
  await saveApplication(
    temporary,
    { status: "INTERVIEW", note: "Nota minha", interviewAt: null },
    true,
    local,
  );
  const data = await readWorkspace(local);
  const csv = applicationsCsv(data.applications, data.manualJobs, true);
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain('"Técnica de logística";"Empresa QA"');
  expect(csv).toContain(
    '"\'=Nota QA; ""texto""\ncontinua\nNota da oportunidade"',
  );
  expect(csv).not.toContain(temporary.title);
  expect(csv).not.toContain(temporary.applicationUrl);
  const withoutNotes = applicationsCsv(
    data.applications,
    data.manualJobs,
    false,
  );
  expect(withoutNotes).not.toMatch(
    /Notas pessoais|Nota QA|Nota minha|Nota da oportunidade/,
  );
});

it("records scheduled, changed, completed and cancelled interviews, follow-ups and reopening without note copies", async () => {
  const id = crypto.randomUUID();
  const at = "2026-12-15T11:00:00.000Z";
  const interview = {
    id,
    at,
    title: "Avaliação",
    type: "Entrevista técnica",
    note: "Nota privada da entrevista",
    status: "SCHEDULED",
    updatedAt: at,
  } as const;
  const fields = {
    status: "APPLIED",
    note: "Nota privada antiga",
    interviewAt: null,
    interviews: [interview],
    followUp: { at, title: "Contactar", completed: false },
  } as const;
  await saveApplication(
    alpha,
    { ...fields, interviews: [...fields.interviews] },
    true,
    local,
  );
  const update = { ...interview, status: "COMPLETED" } as const;
  await saveApplication(
    alpha,
    {
      ...fields,
      status: "REJECTED",
      note: "Nova nota",
      interviews: [update],
      followUp: { ...fields.followUp, completed: true },
      archived: true,
    },
    false,
    local,
  );
  await saveApplication(
    alpha,
    {
      ...fields,
      status: "INTERVIEW",
      note: "Nova nota",
      interviews: [{ ...update, status: "CANCELLED" }],
      followUp: { ...fields.followUp, completed: true },
      archived: false,
    },
    false,
    local,
  );
  const data = await readWorkspace(local);
  expect(data.applicationEvents.map(({ type }) => type)).toEqual(
    expect.arrayContaining([
      "APPLICATION_CREATED",
      "NOTE_ADDED",
      "NOTE_UPDATED",
      "INTERVIEW_SCHEDULED",
      "INTERVIEW_COMPLETED",
      "INTERVIEW_CANCELLED",
      "FOLLOW_UP_SCHEDULED",
      "FOLLOW_UP_COMPLETED",
      "APPLICATION_ARCHIVED",
      "APPLICATION_REOPENED",
      "STATUS_CHANGED",
    ]),
  );
  expect(
    data.applicationEvents.find((event) => event.status === "REJECTED"),
  ).toMatchObject({ previousStatus: "APPLIED" });
  expect(JSON.stringify(data.applicationEvents)).not.toContain("Nota privada");
  await changeJobStatus(alpha, "DISCARDED", local);
  expect((await readWorkspace(local)).jobStates[0].status).toBe("IN_PROGRESS");
});

it("requires explicit choices for conflicting interview and manual notes as well as application notes", async () => {
  const result = await saveManualOpportunity(
    sample,
    "application",
    undefined,
    false,
    local,
  );
  if (result.state !== "saved") throw new Error(result.state);
  const item = result.item;
  const snapshot = manualSnapshot(item);
  const at = "2026-12-15T11:00:00.000Z";
  const interview = {
    id: crypto.randomUUID(),
    at,
    title: "",
    type: "Teste técnico",
    note: "Nota atual da entrevista",
    status: "SCHEDULED",
    updatedAt: at,
  } as const;
  const fields = {
    status: "APPLIED",
    note: "",
    interviewAt: null,
    interviews: [interview],
  } as const;
  await saveApplication(
    snapshot,
    { ...fields, interviews: [...fields.interviews] },
    false,
    local,
  );
  const original = await makeBackup(local);
  const imported = {
    ...original,
    manualJobs: [
      { ...item, note: "Nota importada da oportunidade", updatedAt: at },
    ],
    applications: [
      {
        ...original.applications[0],
        interviews: [{ ...interview, note: "Nota importada da entrevista" }],
      },
    ],
  };
  const interference = previewMerge(await readWorkspace(local), imported);
  expect(interference.notes.map(({ id }) => id)).toEqual([
    item.id + "/manual",
    item.id + "/interview/" + interview.id,
  ]);
  const merged = await mergeWorkspace(
    imported,
    {
      profile: "current",
      notes: {
        [item.id + "/manual"]: "current",
        [item.id + "/interview/" + interview.id]: "imported",
      },
    },
    local,
  );
  expect(merged.manualJobs[0].note).toBe(sample.note);
  expect(merged.applications[0].interviews?.[0].note).toBe(
    "Nota importada da entrevista",
  );
});
