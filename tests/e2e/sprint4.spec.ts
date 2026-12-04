import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { alpha, temporary } from "../fixtures/jobs";
import { initialize, mockJobs } from "./setup-workspace";

const navigation = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name, exact: true });
const modal = (page: Page) => page.getByRole("dialog");
const manualName = "Oportunidade de demonstração";
const manualCompany = "Empresa de teste";

async function openManual(page: Page) {
  await navigation(page, "Candidaturas").click();
  await page.getByRole("button", { name: "Adicionar oportunidade" }).click();
}

async function accessibility(page: Page, label: string) {
  await page.evaluate(async () => {
    await new Promise<void>((done) => requestAnimationFrame(() => done()));
    const transitions = document
      .getAnimations()
      .filter((animation) =>
        Number.isFinite(animation.effect?.getComputedTiming().endTime),
      );
    await Promise.allSettled(
      transitions.map((animation) => animation.finished),
    );
  });
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    })),
    label,
  ).toEqual([]);
}

for (const width of [1920, 1440, 1280, 1024, 768, 390, 360, 320]) {
  test(`reflows navigation, filters and dialogs at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockJobs(page);
    await initialize(page);
    const fits = () =>
      page.evaluate(() => {
        const dialog = document.querySelector("[role=dialog]");
        return (
          document.documentElement.scrollWidth <= innerWidth &&
          (!dialog || dialog.scrollWidth <= dialog.clientWidth + 1)
        );
      });
    const center = await page.locator(".brand").evaluate((node) => {
      const position = node.getBoundingClientRect();
      return Math.abs(position.left + position.width / 2 - innerWidth / 2);
    });
    expect(center).toBeLessThan(2);
    await navigation(page, "Explorar").click();
    await expect(
      page.getByRole("heading", { name: "Explorar vagas" }),
    ).toBeVisible();
    expect(await fits()).toBe(true);
    await page
      .getByRole("combobox", {
        name: "Distrito ou região autónoma",
        exact: true,
      })
      .selectOption("Lisboa");
    await expect(
      page.getByRole("button", { name: "Limpar filtros", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Limpar filtros", exact: true })
      .click();
    await expect(
      page.getByRole("combobox", {
        name: "Distrito ou região autónoma",
        exact: true,
      }),
    ).toHaveValue("");
    await page.getByRole("button", { name: "Ativar tema escuro" }).click();
    await page.getByRole("button", { name: "Filtros", exact: true }).click();
    expect(await fits()).toBe(true);
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Filtros", exact: true }),
    ).toBeFocused();
    expect(await fits()).toBe(true);
  });
}

test("searches from the landing page before onboarding and sends only the explicit query", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      requests.push(request.url());
  });
  await mockJobs(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("banner")).toHaveCSS("backdrop-filter", "none");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(requests).toEqual([]);

  const search = page.getByRole("searchbox", { name: "Pesquisar vagas" });
  await search.fill("  Frontend  ");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(search).toHaveValue("Frontend");
  await expect(
    page.getByRole("button", { name: alpha.title, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("A mostrar 1 de 1 vaga", { exact: true }),
  ).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
  const jobsRequest = requests.find(
    (url) => new URL(url).pathname === "/api/jobs",
  );
  expect(new URL(jobsRequest!).searchParams.get("q")).toBe("Frontend");
  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  await expect(
    modal(page).getByRole("link", { name: "Consultar anúncio original" }),
  ).toHaveAttribute("href", alpha.applicationUrl!);
  await expect(
    modal(page).getByText("Por indicar", { exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(search).toHaveValue("Frontend");
  await page.getByRole("link", { name: "Configurar perfil" }).click();
  await expect(page).toHaveURL(/\/inicio$/);
});

test("counts loaded results and expands the explanation for partial results", async ({
  page,
}) => {
  const cursors: (string | null)[] = [];
  const jobs = Array.from({ length: 225 }, (_, index) => ({
    ...alpha,
    id: `test-count-${index}`,
  }));
  await page.route("**/api/jobs?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    cursors.push(params.get("cursor"));
    const offset = Number(params.get("cursor"));
    const next = offset + Number(params.get("limit"));
    return route.fulfill({
      json: {
        jobs: jobs.slice(offset, next),
        nextCursor: next < jobs.length ? String(next) : null,
      },
    });
  });
  await page.route("**/api/temporary", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.route("**/api/catalog", (route) =>
    route.fulfill({ json: { totals: null } }),
  );
  await page.goto("/explorar");
  await expect(
    page.getByRole("heading", { name: "75 vagas carregadas" }),
  ).toBeVisible();
  const showMore = page.getByRole("button", { name: "Mostrar mais vagas" });
  await showMore.click();
  await showMore.click();
  expect(cursors).toEqual([null]);
  await page.getByRole("button", { name: "Carregar mais" }).click();
  await expect(
    page.getByRole("heading", { name: "225 vagas carregadas" }),
  ).toBeVisible();
  expect(cursors).toEqual([null, "75"]);
  await expect(page.getByText("Bons Empregos indisponível.")).toBeHidden();
  await page.locator(".partial-catalog summary").press("Enter");
  await expect(page.getByText("Bons Empregos indisponível.")).toBeVisible();
});

test("passes automated accessibility checks on critical journeys and traps focus in the editor", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await mockJobs(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Começar" })).toBeVisible();
  await accessibility(page, "Landing");
  await initialize(page);
  await accessibility(page, "Dashboard claro");
  await navigation(page, "Explorar").click();
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await accessibility(page, "Explorar escuro");
  const trigger = page.getByRole("button", { name: alpha.title, exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(modal(page)).toBeVisible();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"]')),
      ),
    ).toBe(true);
  }
  await accessibility(page, "Detalhes da vaga");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await openManual(page);
  await expect(modal(page).getByLabel("Cargo", { exact: true })).toBeVisible();
  await accessibility(page, "Oportunidade manual");
});

test("keeps personal preference changes and HTML-like manual data local across tabs", async ({
  page,
  context,
}) => {
  const traffic: { url: string; method: string; body: string | null }[] = [];
  context.on("request", (request) =>
    traffic.push({
      url: request.url(),
      method: request.method(),
      body: request.postData(),
    }),
  );
  await mockJobs(page);
  await initialize(page);
  await page.getByRole("link", { name: "Definições" }).click();
  await page
    .getByRole("textbox", { name: "Distrito ou cidade" })
    .fill("Confidencial QA 4");
  await page
    .getByRole("button", { name: "Guardar preferências", exact: true })
    .click();
  const second = await context.newPage();
  await mockJobs(second);
  await second.goto("/candidaturas");
  await expect(
    second.getByRole("heading", { name: "Candidaturas", exact: true }),
  ).toBeVisible();
  await openManual(page);
  const title = '<img src="https://blocked.example.invalid/pixel">';
  await modal(page).getByLabel("Cargo", { exact: true }).fill(title);
  await modal(page).getByLabel("Empresa", { exact: true }).fill(manualCompany);
  await modal(page)
    .getByLabel("URL do anúncio (opcional)")
    .fill("https://blocked.example.invalid/carreira");
  await modal(page).getByLabel("Notas pessoais").fill("Nota reservada QA4");
  await modal(page).getByLabel("Ao guardar").selectOption("application");
  await modal(page)
    .getByRole("button", { name: "Guardar oportunidade", exact: true })
    .click();
  await expect(
    second.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(
    second.locator('img[src*="blocked.example.invalid"]'),
  ).toHaveCount(0);
  await second.reload();
  await expect(
    second.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  expect(
    traffic.every(
      ({ url, method, body }) =>
        url.startsWith("http://127.0.0.1:5174/") && method === "GET" && !body,
    ),
  ).toBe(true);
  expect(JSON.stringify(traffic)).not.toMatch(
    /Confidencial|reservada|blocked\.example|manual-[0-9a-f]{8}-/,
  );
});

test("temporary results disappear in already open tabs and stay absent after a failed reload", async ({
  page,
  context,
}) => {
  test.setTimeout(45_000);
  const second = await context.newPage();
  await page.clock.install();
  await second.clock.install();
  let active = true;
  const validFor = 30 * 60_000;
  const expiresAt = new Date(Date.now() + validFor).toISOString();
  for (const tab of [page, second]) {
    await mockJobs(tab);
    await tab.route("**/api/temporary", (route) =>
      active
        ? route.fulfill({
            json: {
              jobs: [{ ...temporary, temporaryUntil: expiresAt }],
              expiresAt,
              enabled: true,
            },
          })
        : route.fulfill({
            status: 503,
            json: { error: "TEMPORARY_SOURCE_UNAVAILABLE" },
          }),
    );
  }
  await initialize(page);
  await navigation(page, "Explorar").click();
  await page.getByRole("button", { name: "Todas as vagas" }).click();
  await second.goto("/explorar");
  const visible = (tab: Page) =>
    tab.getByRole("button", { name: temporary.title, exact: true });
  await expect(visible(page)).toBeVisible();
  await expect(visible(second)).toBeVisible();
  active = false;
  await page.clock.fastForward(validFor + 5_000);
  await second.clock.fastForward(validFor + 5_000);
  await expect(visible(page)).toHaveCount(0);
  await expect(visible(second)).toHaveCount(0);
  const failedReload = second.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/temporary" &&
      response.status() === 503,
  );
  await second.reload();
  await failedReload;
  await second.locator(".partial-catalog summary").click();
  await expect(second.getByText("Bons Empregos indisponível.")).toBeVisible();
  await expect(visible(second)).toHaveCount(0);
});

test("preserves safe navigation when IndexedDB is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", { value: undefined }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Armazenamento indisponível" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Privacidade", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Privacidade", exact: true }),
  ).toBeVisible();
});

async function mockSources(page: Page) {
  await page.route("**/api/sources", (route) =>
    route.fulfill({
      json: {
        sources: [
          {
            id: "okemprego",
            name: "OkEmprego",
            url: "https://www.okemprego.com/pt/",
            coverage: "Snapshot integral de anúncios ativos em Portugal.",
            active: 2,
            status: "ACTIVE",
            lastSuccessfulAt: alpha.lastVerifiedAt,
            lastAttemptAt: alpha.lastVerifiedAt,
            state: "success",
            nextAttemptAt: null,
            counts: null,
          },
          {
            id: "bep",
            name: "BEP",
            url: "https://www.bep.gov.pt/",
            coverage: "Concursos do setor público.",
            active: 0,
            status: "PENDING_PERMISSION",
            lastSuccessfulAt: null,
            lastAttemptAt: null,
            state: "never",
            nextAttemptAt: null,
            counts: null,
          },
        ],
      },
    }),
  );
  await page.route("**/api/catalog", (route) =>
    route.fulfill({
      json: {
        active: 2,
        domestic: 2,
        international: 0,
        onsite: 0,
        hybrid: 1,
        domesticRemote: 1,
        publicSector: 0,
        privateSector: 2,
        companies: 2,
        districts: { Lisboa: 1, Porto: 1 },
        categories: { "Tecnologia e IT": 1, "Finanças e contabilidade": 1 },
      },
    }),
  );
}

for (const width of [1440, 1280, 390])
  for (const theme of ["light", "dark"] as const) {
    test(`captures Sprint 4 screens at ${width}px in ${theme} theme`, async ({
      page,
    }) => {
      test.skip(
        process.env.SPRINT4_CAPTURE !== "1",
        "Capturas locais a pedido",
      );
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: width < 500 ? 860 : 1000 });
      await mockJobs(page);
      await mockSources(page);
      const capture = async (label: string) => {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: `artifacts/sprint4/screens/${width}-${theme}-${label}.png`,
          animations: "disabled",
        });
      };
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Começar" })).toBeVisible();
      await capture("01-inicio");
      await page.getByRole("link", { name: "Começar" }).click();
      await expect(
        page.getByRole("button", { name: "Tecnologia e IT", exact: true }),
      ).toBeVisible();
      await capture("02-acolhimento");
      await page
        .getByRole("button", { name: "Tecnologia e IT", exact: true })
        .click();
      for (let step = 0; step < 3; step++)
        await page
          .getByRole("button", { name: "Continuar", exact: true })
          .click();
      await page.getByRole("button", { name: "Criar o meu espaço" }).click();
      await expect(
        page.getByRole("heading", { name: "Recomendações para ti" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: alpha.title, exact: true }),
      ).toBeVisible();
      await capture("03-painel");
      await navigation(page, "Explorar").click();
      const listing = page.getByRole("button", {
        name: alpha.title,
        exact: true,
      });
      await expect(listing).toBeVisible();
      await capture("04-explorar");
      await page
        .getByRole("combobox", {
          name: "Distrito ou região autónoma",
          exact: true,
        })
        .selectOption("Lisboa");
      await page
        .getByRole("combobox", { name: "Modelo de trabalho", exact: true })
        .selectOption("Remoto");
      await capture("05-filtros");
      await listing.click();
      await expect(
        modal(page).getByRole("link", { name: "Consultar anúncio original" }),
      ).toBeVisible();
      await capture("06-detalhes");
      await modal(page)
        .getByRole("button", { name: "Guardar", exact: true })
        .click();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Guardar pesquisa" }).click();
      await modal(page)
        .getByLabel("Nome da pesquisa")
        .fill("Pesquisa de demonstração");
      await modal(page)
        .getByRole("button", { name: "Guardar", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Pesquisas guardadas", exact: true })
        .click();
      await expect(
        modal(page).getByText("Pesquisa de demonstração", { exact: true }),
      ).toBeVisible();
      await capture("11-pesquisas");
      await page.keyboard.press("Escape");
      await navigation(page, "Favoritos").click();
      await expect(listing).toBeVisible();
      await capture("07-favoritos");
      await openManual(page);
      await modal(page).getByLabel("Cargo", { exact: true }).fill(manualName);
      await modal(page)
        .getByLabel("Empresa", { exact: true })
        .fill(manualCompany);
      await modal(page).getByLabel("Ao guardar").selectOption("application");
      await capture("10-formulario-manual");
      await modal(page)
        .getByRole("button", { name: "Guardar oportunidade", exact: true })
        .click();
      const application = page
        .getByRole("heading", { name: manualName, exact: true })
        .getByRole("button");
      await expect(application).toBeVisible();
      await capture("08-candidaturas");
      await application.click();
      await modal(page)
        .getByRole("combobox", { name: "Estado", exact: true })
        .selectOption("INTERVIEW");
      await modal(page)
        .getByRole("button", { name: "Guardar alterações", exact: true })
        .click();
      await application.click();
      const history = modal(page).getByRole("heading", {
        name: "Histórico",
        exact: true,
      });
      await history.scrollIntoViewIfNeeded();
      await capture("09-historico");
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: "Definições" }).click();
      await expect(
        page.getByRole("heading", { name: "Definições", exact: true }),
      ).toBeVisible();
      await capture("12-preferencias");
      await page.getByRole("button", { name: "Exportar JSON" }).click();
      const downloading = page.waitForEvent("download");
      await modal(page)
        .getByRole("button", { name: "Descarregar JSON" })
        .click();
      const data = JSON.parse(
        await readFile(await (await downloading).path(), "utf8"),
      );
      data.applications[0].note = "Texto de demonstração.";
      await page.getByLabel("Ficheiro de cópia de segurança").setInputFiles({
        name: "fixture.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
      });
      await modal(page).getByLabel("Modo de importação").selectOption("merge");
      await modal(page)
        .getByRole("group", { name: /Notas em conflito/ })
        .scrollIntoViewIfNeeded();
      await capture("13-combinar-backup");
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: "Fontes", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Cobertura atual" }),
      ).toBeVisible();
      await capture("14-fontes");
      await page
        .getByRole("link", { name: "Privacidade", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Privacidade", exact: true }),
      ).toBeVisible();
      await capture("15-privacidade");
    });
  }
