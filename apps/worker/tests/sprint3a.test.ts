import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { portugalDivisions, portugalLocation } from "@entrevagas/shared";
import { approvedAdapter } from "../src/sources/approved";
import { classifyRoleCategory } from "../src/normalization/classification";
import {
  normalizeOkEmprego,
  parseOkEmpregoSnapshot,
} from "../src/sources/adapters/okemprego";
import {
  bonsExpiresAt,
  normalizeBonsEmpregos,
  parseBonsFeed,
} from "../src/sources/adapters/bonsempregos";
import {
  createJoobleAdapter,
  normalizeJooble,
} from "../src/sources/adapters/jooble";
import {
  createITJobsAdapter,
  normalizeITJobs,
} from "../src/sources/adapters/itjobs";
import { remoteGeography } from "../src/normalization/geography";
import {
  canonicalKey,
  comparableJobKey,
  stableId,
} from "../src/deduplication/identity";
import { getJob } from "../src/repositories/catalog";
import { syncSource } from "../src/ingestion/sync";
import { sourceRegistry } from "../src/sources/registry";

const older = "2026-11-29T12:00:00.000Z";
const newer = "2026-11-30T12:00:00.000Z";
const ok = {
  id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  url: "https://www.okemprego.com/pt/empregos/tecnico-teste",
  country: "PT",
  title: "Técnico de testes",
  company: "Empresa Exemplo",
  city: "Lisbon",
  remote: "onsite",
  category: "it-data",
  hoursType: "full-time",
  postedAt: older,
  description: "<p>Texto protegido</p>",
  salary: { min: 1300, max: 1800, currency: "EUR", period: "monthly" },
};
const bons = {
  jobid: "101",
  jobtitle: "Engenheiro (híbrido)",
  jobcompany: "Empresa Exemplo",
  joburl: "https://www.bonsempregos.com/oferta-emprego/teste",
  jobloc: "Porto",
  jobdate: "2026-11-29T12:00:00Z",
  jobdescription: "Não guardar",
};
const jooble = {
  id: 123,
  title: "Enfermeiro",
  location: "Funchal, Madeira",
  company: "Teste",
  link: "https://pt.jooble.org/jdp/123",
  updated: newer,
};
const itjobs = {
  id: 4,
  title: "Senior Python Developer",
  company: { name: "Teste", email: "private@example.org" },
  slug: "senior-python-developer",
  country: "PT",
  locations: [{ name: "Oporto" }],
  workModel: 2,
  types: [{ name: "Full Time" }],
  technologies: [{ name: "PostgreSQL" }],
  body: "Texto",
  salaryMin: 30000,
};

afterEach(() => vi.unstubAllGlobals());

describe("território e elegibilidade", () => {
  it("uses all CAOP municipalities and official regions", () => {
    expect(Object.keys(portugalDivisions)).toHaveLength(20);
    expect(Object.values(portugalDivisions).flat()).toHaveLength(308);
    expect(portugalLocation({ locality: "Lisbon" })).toEqual({
      district: "Lisboa",
      city: "Lisboa",
    });
    expect(portugalLocation({ locality: "Oporto" }).city).toBe("Porto");
    expect(portugalLocation({ district: "Azores" }).district).toBe(
      "Região Autónoma dos Açores",
    );
    expect(portugalLocation({ locality: "Funchal" }).district).toBe(
      "Região Autónoma da Madeira",
    );
    expect(portugalLocation({ locality: "Sofia" })).toEqual({
      district: null,
      city: null,
    });
    expect(
      portugalLocation({ locality: "Porto", district: "Lisboa" }).city,
    ).toBeNull();
  });
  it.each([
    ["Europe", "INTERNATIONAL_REMOTE_UNCONFIRMED"],
    ["EMEA", "INTERNATIONAL_REMOTE_UNCONFIRMED"],
    ["Worldwide", "INTERNATIONAL_REMOTE_PT_ELIGIBLE"],
    ["Bulgaria, Portugal, Spain", "INTERNATIONAL_REMOTE_PT_ELIGIBLE"],
    ["United States only", "NOT_ELIGIBLE_IN_PORTUGAL"],
    ["Worldwide, United States", "NOT_ELIGIBLE_IN_PORTUGAL"],
    ["Worldwide except Portugal", "NOT_ELIGIBLE_IN_PORTUGAL"],
    ["Portugal, United States only", "INTERNATIONAL_REMOTE_UNCONFIRMED"],
    ["Remote", "UNKNOWN"],
    [null, "UNKNOWN"],
  ])("interprets restrictions %s as %s", (source, scope) => {
    expect(remoteGeography(source).scope).toBe(scope);
  });
});

describe("fontes portuguesas", () => {
  it("normalizes the full public OkEmprego snapshot with factual metadata only", () => {
    const page = parseOkEmpregoSnapshot({
      country: "PT",
      count: 1,
      generatedAt: older,
      jobs: [
        {
          ...ok,
          validThrough: "2026-12-20T12:00:00.000Z",
          expiresAt: "2026-12-21T12:00:00.000Z",
        },
      ],
    });
    expect(page.jobs[0].content).toMatchObject({
      country: "PT",
      district: "Lisboa",
      city: "Lisboa",
      workModel: "Presencial",
      salaryMin: 1300,
      salaryPeriod: "mês",
      descriptionExcerpt: null,
      expiresAt: "2026-12-20T12:00:00.000Z",
      geography: { scope: "PORTUGAL_DOMESTIC" },
    });
    expect(() =>
      parseOkEmpregoSnapshot({
        country: "PT",
        count: 2,
        generatedAt: older,
        jobs: [ok],
      }),
    ).toThrow(/Contagem/);
    expect(() =>
      parseOkEmpregoSnapshot({
        country: "PT",
        count: 2,
        generatedAt: older,
        jobs: [ok, { ...ok, title: "Alterado" }],
      }),
    ).toThrow(/contraditório/);
    expect(() => normalizeOkEmprego({ ...ok, country: "ES" })).toThrow();
  });

  it("keeps the Bons title and canonical URL and caps expiry by upstream age", () => {
    expect(
      parseBonsFeed({ jobs: [bons], total: 1 }).jobs[0].content,
    ).toMatchObject({
      title: bons.jobtitle,
      companyName: bons.jobcompany,
      country: "PT",
      city: "Porto",
      workModel: "Híbrido",
      sourceUrl: bons.joburl,
    });
    expect(
      normalizeBonsEmpregos({ ...bons, jobloc: "Sofia, Portugal" }),
    ).toBeNull();
    expect(normalizeBonsEmpregos({ ...bons, jobloc: "Madrid" })).toBeNull();
    expect(() => parseBonsFeed({ jobs: [bons], total: 2 })).toThrow(
      /incompleta/,
    );
    expect(bonsExpiresAt(5000, 0)).toBe(3605000);
    expect(bonsExpiresAt(5000, 3000)).toBe(605000);
    expect(bonsExpiresAt(5000, 4000)).toBe(5000);
  });

  it("tests Jooble regional POST, pagination and the permission gate without live requests", async () => {
    const fetch = vi.fn(async (_url: URL, init: RequestInit) => {
      expect(init.method).toBe("POST");
      expect(JSON.parse(String(init.body))).toMatchObject({
        location: "Portugal",
        page: 2,
        ResultOnPage: 25,
      });
      return Response.json({ totalCount: 80, jobs: [jooble] });
    });
    vi.stubGlobal("fetch", fetch);
    const adapter = createJoobleAdapter("only-for-isolated-tests");
    expect((await syncSource(env.DB, adapter)).state).toBe("blocked");
    expect(fetch).not.toHaveBeenCalled();
    const page = await adapter.fetchPage("0", "2");
    expect(page.nextCursor).toBe("3");
    expect(page.jobs[0].content).toMatchObject({
      city: "Funchal",
      publishedAt: null,
    });
    expect(normalizeJooble({ ...jooble, location: "Sofia" })).toBeNull();
  });

  it("tests ITJobs pagination and keeps contacts out of the normalized job", async () => {
    const fetch = vi.fn(async (url: URL) => {
      expect(url.pathname).toBe("/job/list.json");
      return Response.json({
        total: 70,
        page: Number(url.searchParams.get("page")),
        limit: 25,
        results: [itjobs],
      });
    });
    vi.stubGlobal("fetch", fetch);
    const adapter = createITJobsAdapter("only-for-isolated-tests");
    expect((await syncSource(env.DB, adapter)).state).toBe("blocked");
    expect(fetch).not.toHaveBeenCalled();
    const page = await adapter.fetchPage("portugal", "2");
    expect(page.nextCursor).toBe("recent:3");
    expect(
      (await adapter.fetchPage("portugal", page.nextCursor)).nextCursor,
    ).toBe("3");
    expect(
      fetch.mock.calls.map(([url]) => url.searchParams.get("page")),
    ).toEqual(["2", "1"]);
    expect(page.jobs[0].content).toMatchObject({
      country: "PT",
      city: "Porto",
      workModel: "Híbrido",
      experienceLevel: "Sénior",
      skills: ["PostgreSQL", "Python"],
    });
    expect(JSON.stringify(page)).not.toContain("private@example.org");
    expect(normalizeITJobs({ ...itjobs, state: 5 })).toBeNull();
    expect(
      normalizeITJobs({
        ...itjobs,
        locations: [{ id: "29", name: "International" }],
      }),
    ).toBeNull();
    expect(
      normalizeITJobs({ ...itjobs, title: "Gestor de Recursos Humanos" })
        ?.content.category,
    ).toBe("Recursos humanos");
  });

  it("uses only one Jooble request on a transport failure", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    await expect(
      createJoobleAdapter("only-for-isolated-tests").fetchPage("0", null),
    ).rejects.toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("preserves the full Jooble ID and accepts an undisclosed company", async () => {
    const raw = JSON.stringify({
      totalCount: 1,
      jobs: [{ ...jooble, id: "9223372036854775807", company: undefined }],
    }).replace('"9223372036854775807"', "9223372036854775807");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(raw)),
    );
    const result = await createJoobleAdapter("fixture").fetchPage("0", null);
    expect(result.jobs[0]).toMatchObject({
      reference: { externalId: "9223372036854775807" },
      content: { companyName: "Empresa por indicar" },
    });
  });

  it("covers the eight source policies with active slots reserved for verified integrations", () => {
    expect(sourceRegistry.map((source) => source.id)).toEqual([
      "okemprego",
      "bonsempregos",
      "jooble",
      "itjobs",
      "bep",
      "iefp",
      "jobicy",
      "remoteok",
    ]);
    expect(
      sourceRegistry
        .filter((source) => source.status === "ACTIVE")
        .map((source) => source.id),
    ).toEqual(["okemprego", "bonsempregos", "jobicy"]);
  });
});

it("publishes only complete snapshots, preserves IDs and expires withdrawn references", async () => {
  const db = env.DB;
  const parsed = normalizeOkEmprego(ok);
  const id = stableId(parsed.reference);
  const publish = (token: string, generated: string, expected: number) =>
    db
      .prepare("INSERT INTO okemprego_publish VALUES (?,?,?,?,?,?)")
      .bind(token, generated, generated, token, expected, expected)
      .run();
  const row = [
    id,
    parsed.reference.externalId,
    canonicalKey(parsed.reference.url),
    JSON.stringify(parsed.content),
    comparableJobKey(parsed.content),
  ];
  await db
    .prepare("INSERT INTO okemprego_stage VALUES (?,0,?,?)")
    .bind("initial", JSON.stringify([row]), older)
    .run();
  await publish("initial", older, 1);
  expect(await getJob(db, id, newer)).toMatchObject({ status: "ACTIVE" });
  await expect(publish("truncated", newer, 1)).rejects.toThrow(
    /snapshot incompleto/,
  );
  expect(await getJob(db, id, newer)).toMatchObject({ status: "ACTIVE" });
  await expect(publish("stale", older, 0)).rejects.toThrow(/snapshot antigo/);
  await publish("withdrawn", newer, 0);
  expect(await getJob(db, id, newer)).toMatchObject({ id, status: "EXPIRED" });
});

it("keeps Jooble storage blocked and publishes incremental ITJobs statistics", async () => {
  const adapter = approvedAdapter("itjobs", {
    ITJOBS_API_KEY: "fixture-local-key",
    ITJOBS_APPROVAL_REF: "fixture-authorization",
    ITJOBS_INTERVAL_MINUTES: "240",
  });
  expect(
    approvedAdapter("itjobs", { ITJOBS_API_KEY: "fixture-local-key" }),
  ).toBeUndefined();
  const legacyBindings = {
    ITJOBS_API_KEY: "fixture-local-key",
    JOOBLE_API_KEY: "fixture-local-key",
    JOOBLE_APPROVAL_REF: "fixture-authorization",
    JOOBLE_INTERVAL_MINUTES: "60",
  };
  expect(approvedAdapter("jooble", legacyBindings)).toBeUndefined();
  const job = normalizeITJobs(itjobs);
  if (!adapter || !job) throw Error("Adaptador ou anúncio de teste inválido");
  const fetch = vi.fn(async (url: URL) =>
    url.pathname.endsWith("/get.json")
      ? Response.json({ error: { message: "Job not found." } })
      : Response.json({ total: 1, page: 1, limit: 25, results: [itjobs] }),
  );
  vi.stubGlobal("fetch", fetch);
  const now = Date.parse(newer);
  expect(
    (await syncSource(env.DB, createJoobleAdapter("fixture"), now)).state,
  ).toBe("blocked");
  expect(await syncSource(env.DB, adapter, now)).toMatchObject({
    counts: { inserted: 1 },
  });
  expect((await syncSource(env.DB, adapter, now + 1)).state).toBe("skipped");
  const second = await syncSource(
    env.DB,
    adapter,
    now + adapter.minimumIntervalMs,
  );
  expect(second).toMatchObject({ counts: { inserted: 0, duplicates: 1 } });
  expect(fetch).toHaveBeenCalledTimes(2);
  const reference = await env.DB.prepare(
    "SELECT job_id, checked_at FROM job_sources WHERE source_id=? AND external_id=?",
  )
    .bind(job.reference.sourceId, job.reference.externalId)
    .first();
  expect(reference).toEqual({
    job_id: stableId(job.reference),
    checked_at: newer,
  });

  const before = await env.DB.prepare(
    "SELECT json_extract(summary, '$.active') AS active FROM catalog_statistics",
  ).first<number>("active");
  const later = now + 25 * 3_600_000;
  expect((await syncSource(env.DB, adapter, later)).state).toBe("success");
  expect(fetch.mock.calls.map(([url]) => url.pathname)).toEqual([
    "/job/list.json",
    "/job/list.json",
    "/job/list.json",
    "/job/get.json",
  ]);
  expect(
    await getJob(
      env.DB,
      stableId(job.reference),
      new Date(later).toISOString(),
    ),
  ).toMatchObject({ status: "EXPIRED" });
  expect(
    await env.DB.prepare(
      "SELECT json_extract(summary, '$.active') AS active FROM catalog_statistics",
    ).first("active"),
  ).toBe(Number(before) - 1);
});

it.each([
  ["Gestor de Projetos de TI", "Finanças e contabilidade", "Tecnologia e IT"],
  [
    "Especialista em Remuneração e Benefícios",
    "Hotelaria e turismo",
    "Recursos humanos",
  ],
  [
    "Especialista Administrativo Júnior – Crédito de Habitação",
    "Administração",
    "Finanças e contabilidade",
  ],
  ["Restaurant Manager – software e tecnologia", null, "Hotelaria e turismo"],
  ["Nurse – hospital digital", null, "Saúde"],
  ["Gestão de sistema digital", null, null],
  ["Vendedor de Loja", "Retalho", "Retalho"],
  ["Junior Backend Developer", null, "Tecnologia e IT"],
] as const)("classifies the role in %s", (title, fallback, expected) => {
  expect(classifyRoleCategory(title, fallback)).toBe(expected);
});
