import { expect, test } from "@playwright/test";
import { alpha, temporary } from "../fixtures/jobs";
import { mockJobs } from "./setup-workspace";

const source = {
  id: "fixture",
  name: "Fonte de demonstração",
  url: "https://example.org",
  coverage: "Portugal",
  status: "ACTIVE",
  state: "success",
  lastSuccessfulAt: null,
  lastAttemptAt: null,
  nextAttemptAt: null,
  counts: null,
  active: 1,
};
const stats = {
  active: 1,
  domestic: 1,
  international: 0,
  onsite: 1,
  hybrid: 0,
  domesticRemote: 0,
  publicSector: 0,
  privateSector: 1,
  companies: 1,
  districts: { Lisboa: 1 },
  categories: {},
};

test("keeps source statuses available when catalog counters fail", async ({
  page,
}) => {
  let sources = 0;
  let counters = 0;
  await page.route("**/api/sources", (route) => {
    sources++;
    return route.fulfill({ json: { sources: [source] } });
  });
  await page.route("**/api/catalog", (route) => {
    counters++;
    return route.fulfill(counters === 1 ? { status: 503 } : { json: stats });
  });
  await page.goto("/fontes");
  await expect(page.getByRole("heading", { name: source.name })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Contagens do catálogo indisponíveis" }),
  ).toBeVisible();
  expect(sources).toBe(1);
  await page.getByRole("button", { name: "Tentar obter contagens" }).click();
  await expect(
    page.getByRole("heading", { name: "Cobertura atual" }),
  ).toBeVisible();
  expect(sources).toBe(1);
  expect(counters).toBe(2);
});

test("keeps general discovery available and respects the temporary source retry delay", async ({
  page,
}) => {
  await page.clock.install();
  await mockJobs(page);
  let attempts = 0;
  await page.route("**/api/temporary", async (route) => {
    attempts++;
    if (attempts === 1)
      return route.fulfill({ status: 503, headers: { "Retry-After": "120" } });
    const now = await page.evaluate(() => Date.now());
    const expiresAt = new Date(now + 3_600_000).toISOString();
    return route.fulfill({
      json: {
        jobs: [{ ...temporary, temporaryUntil: expiresAt }],
        expiresAt,
        serverTime: new Date(now).toISOString(),
        enabled: true,
      },
    });
  });
  await page.goto("/explorar");
  await expect(
    page.getByRole("button", { name: "Frontend Developer", exact: true }),
  ).toBeVisible();
  const partial = page.locator(".partial-catalog summary");
  await partial.click();
  await expect(page.getByText("Bons Empregos indisponível.")).toBeVisible();
  await page.clock.fastForward(110_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  expect(attempts).toBe(1);
  await page.clock.fastForward(12_000);
  await expect(
    page.getByRole("button", { name: temporary.title, exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
});

test("uses the Nordic Green cursors selectively and offers a persistent native option", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "Pesquisar vagas" });
  const button = page.getByRole("button", { name: "Pesquisar", exact: true });
  const root = page.locator("body");
  await expect(root).toHaveCSS("cursor", /arrow-light\.svg.* 4 2, default/);
  await expect(button).toHaveCSS("cursor", /hand-light\.svg.* 10 2, pointer/);
  await expect(search).toHaveCSS("cursor", "auto");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await expect(root).toHaveCSS("cursor", /arrow-dark\.svg/);
  await expect(button).toHaveCSS("cursor", /hand-dark\.svg/);
  for (const asset of ["arrow-light", "arrow-dark", "hand-light", "hand-dark"])
    expect(
      (await page.request.get("/branding/cursors/" + asset + ".svg")).ok(),
    ).toBe(true);
  await page.emulateMedia({ contrast: "more" });
  await expect(button).toHaveCSS("cursor", "pointer");
  await page.emulateMedia({
    contrast: "no-preference",
    forcedColors: "active",
  });
  await expect(button).toHaveCSS("cursor", "pointer");
  await page.emulateMedia({ forcedColors: "none" });
  await page.getByRole("link", { name: "Definições" }).click();
  await page.getByRole("checkbox", { name: "Usar cursor do sistema" }).check();
  await page.goto("/");
  await expect(button).toHaveCSS("cursor", "pointer");
  await expect(page.locator("html")).toHaveAttribute("data-native-cursor", "");

  const touch = await browser.newPage({
    baseURL,
    hasTouch: true,
    isMobile: true,
  });
  try {
    await touch.goto("/");
    await expect(
      touch.getByRole("button", { name: "Pesquisar", exact: true }),
    ).toHaveCSS("cursor", "pointer");
  } finally {
    await touch.close();
  }
});

test("distinguishes published, loaded and filtered vacancies without extra page requests", async ({
  page,
}) => {
  let summaryRequests = 0;
  const pageSizes: string[] = [];
  await page.route("**/api/catalog", (route) => {
    summaryRequests++;
    return route.fulfill({
      json: { totals: { active: 9709, domestic: 9697 } },
    });
  });
  await page.route("**/api/temporary", (route) =>
    route.fulfill({ json: { jobs: [], expiresAt: null, enabled: false } }),
  );
  await page.route("**/api/jobs?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    pageSizes.push(params.get("limit")!);
    const q = params.get("q");
    return route.fulfill({
      json: {
        jobs: Array.from({ length: q === "Frontend" ? 1 : 75 }, (_, index) => ({
          ...alpha,
          id: "counter-" + index,
        })),
        nextCursor: q === "Frontend" ? null : "next",
      },
    });
  });
  await page.goto("/explorar");
  await expect(
    page.getByRole("heading", { name: "9 709 vagas disponíveis" }),
  ).toBeVisible();
  await expect(page.locator(".result-progress")).toHaveText(
    "A mostrar 30 de 9 697 vagas em Portugal · 75 carregadas",
  );
  expect(pageSizes).toEqual(["75"]);
  const search = page.getByRole("searchbox", { name: "Pesquisar vagas" });
  await search.fill("Front");
  await expect(page.locator(".result-progress")).toContainText(
    "Total filtrado indisponível",
  );
  await search.fill("Frontend");
  await expect(page.locator(".result-progress")).toHaveText(
    "A mostrar 1 de 1 vaga",
  );
  expect(summaryRequests).toBe(1);
  expect(pageSizes).toEqual(["75", "75", "75"]);
});
