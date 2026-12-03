import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { jobContent, type Job } from "@entrevagas/shared";
import {
  persistPage,
  persistVerification,
  getCatalogCounts,
} from "../src/repositories/catalog";
import {
  publishCatalogStatisticsSql,
  readCatalogStatistics,
} from "../src/repositories/catalog-statistics";
import { api } from "../src/routes/api";

function listing(
  externalId: string,
  sourceId: string,
  title: string,
  companyName: string,
  publishedAt: string,
  expiresAt: string | null = null,
) {
  const url = `https://example.invalid/catalog-stats/${sourceId}/${externalId}`;
  return {
    content: jobContent.parse({
      title,
      companyName,
      sourceUrl: url,
      applicationUrl: url,
      country: "PT",
      district: "Lisboa",
      city: "Lisboa",
      locationLabel: "Lisboa",
      geographicEligibility: "CONFIRMED",
      workModel: "Remoto",
      category: "Tecnologia e IT",
      sector: "Privado",
      employmentType: null,
      experienceLevel: null,
      skills: [],
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      descriptionExcerpt: null,
      publishedAt,
      expiresAt,
      ...(sourceId === "remoteok" && {
        geography: {
          scope: "INTERNATIONAL_REMOTE_PT_ELIGIBLE",
          employerCountry: null,
          applicantCountries: ["PT"],
          worldwide: false,
          restrictions: null,
        },
      }),
    }),
    reference: { sourceId, sourceName: "Fonte sintética", externalId, url },
  };
}

function save(job: ReturnType<typeof listing>, now: string) {
  return persistPage(
    env.DB,
    { jobs: [job], fetched: 1, rejected: 0, nextCursor: null },
    now,
  );
}

it("publishes durable counts with one row read and keeps verification and withdrawal atomic", async () => {
  const now = new Date().toISOString();
  await save(listing("one", "jobicy", "Vaga um", "Empresa A", now), now);
  await save(listing("two", "okemprego", "Vaga dois", "Empresa A", now), now);
  expect(await readCatalogStatistics(env.DB, now)).toEqual(
    await getCatalogCounts(env.DB, now),
  );
  const compare = await env.DB.prepare(
    "SELECT summary FROM catalog_statistics WHERE singleton=1 AND dirty=0",
  ).all();
  expect(compare.meta.rows_read).toBe(1);

  await persistVerification(
    env.DB,
    "jobicy",
    ["one"],
    new Map([["one", "closed"]]),
    now,
  );
  expect((await readCatalogStatistics(env.DB, now)).active).toBe(1);

  const remove = env.DB.prepare(
    "INSERT INTO catalog_removals VALUES (?,?)",
  ).bind("okemprego--two", now);
  await expect(
    env.DB.batch([
      remove,
      env.DB.prepare(
        "INSERT INTO catalog_statistics (singleton, as_of) VALUES (2, '')",
      ),
    ]),
  ).rejects.toThrow();
  expect((await readCatalogStatistics(env.DB, now)).active).toBe(1);
  await env.DB.batch([remove, env.DB.prepare(publishCatalogStatisticsSql)]);
  const response = await api.request(
    "/api/catalog",
    {},
    { DB: env.DB, BONS_ENABLED: "false" },
  );
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toMatchObject({
    active: 0,
    companies: 0,
    districts: {},
    categories: {},
  });
});

it("corrects expiries, Remote OK replacements and temporary company overlap without persisting offer data", async () => {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const expires = new Date(nowMs + 60_000).toISOString();
  const after = new Date(nowMs + 60_001).toISOString();
  await save(
    listing("remote", "remoteok", "Função remota", "Empresa Remota", now),
    now,
  );
  await save(
    listing(
      "preferred",
      "jobicy",
      "Função remota",
      "Empresa Remota",
      now,
      expires,
    ),
    now,
  );
  await save(
    listing(
      "gone",
      "jobicy",
      "Função nacional",
      "Empresa a expirar",
      now,
      expires,
    ),
    now,
  );
  expect(await readCatalogStatistics(env.DB, now)).toMatchObject({
    active: 2,
    domestic: 2,
    international: 0,
    companies: 2,
  });
  const temp = (companyName: string): Job => {
    const { content, reference } = listing(
      "transient",
      "fixture",
      "Marcador temporário",
      companyName,
      now,
    );
    return {
      ...content,
      id: "bons-test",
      status: "ACTIVE",
      sourceReferences: [reference],
      firstSeenAt: now,
      lastSeenAt: now,
      lastVerifiedAt: now,
    };
  };
  expect(
    await readCatalogStatistics(env.DB, after, [
      temp("Empresa Remota"),
      temp(" Empresa TEMP "),
      temp("empresa temp"),
      { ...temp("Cache expirada"), temporaryUntil: expires },
      { ...temp("Vaga expirada"), expiresAt: expires },
    ]),
  ).toMatchObject({
    active: 4,
    eligible: 4,
    domestic: 3,
    international: 1,
    companies: 2,
    domesticRemote: 3,
    districts: { Lisboa: 3 },
    categories: { "Tecnologia e IT": 4 },
  });
  expect(await readCatalogStatistics(env.DB, after)).toMatchObject({
    active: 1,
    domestic: 0,
    international: 1,
    companies: 1,
    districts: {},
  });
  expect(
    await env.DB.prepare(
      "SELECT count(*) AS total FROM catalog_statistics_companies WHERE company='empresa temp'",
    ).first("total"),
  ).toBe(0);
});
