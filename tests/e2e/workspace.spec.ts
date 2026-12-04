import { expect, test } from "@playwright/test";
import { alpha, beta, remote, temporary } from "../fixtures/jobs";

import { initialize, mockJobs } from "./setup-workspace";

test("onboards, filters, saves, discards, recovers and tracks applications without sending workspace data", async ({
  page,
}) => {
  const observed: { url: string; method: string; body: string | null }[] = [];
  page.on("request", (request) => {
    if (
      request.resourceType() === "fetch" ||
      request.resourceType() === "xhr" ||
      request.method() !== "GET"
    ) {
      observed.push({
        url: request.url(),
        method: request.method(),
        body: request.postData(),
      });
    }
  });
  await mockJobs(page);
  await initialize(page);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "O teu próximo passo.", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: alpha.title })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Resumo do teu espaço" })
    .getByRole("link", { name: /por analisar/i })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Estado", exact: true }),
  ).toHaveValue("TO_REVIEW");
  await page.getByRole("button", { name: "Todas as vagas" }).click();
  const search = page.getByRole("searchbox", { name: "Pesquisar vagas" });
  await search.fill("contábilidade");
  await expect(
    page.getByRole("button", { name: beta.title, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: alpha.title, exact: true }),
  ).toHaveCount(0);
  await search.clear();
  const area = page.getByRole("combobox", {
    name: "Área profissional",
    exact: true,
  });
  await area.selectOption("Tecnologia e IT");
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Competência", exact: true })
    .fill("React");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText(/^A mostrar 1 vaga/)).toBeVisible();

  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: alpha.title });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Consultar anúncio original" }),
  ).toHaveAttribute("href", alpha.applicationUrl);
  await expect(
    dialog.getByRole("heading", { name: /de afinidade/ }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Guardada", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Descartar", exact: true }).click();
  await expect(
    dialog.getByRole("combobox", { name: "Estado da vaga", exact: true }),
  ).toHaveValue("DISCARDED");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Anular" }).click();
  await expect(
    page.getByRole("button", { name: alpha.title, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  await dialog.getByRole("button", { name: "Descartar", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Visão geral" }).click();
  await page
    .getByRole("navigation", { name: "Resumo do teu espaço" })
    .getByRole("link", { name: /Descartadas/ })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Estado", exact: true }),
  ).toHaveValue("DISCARDED");
  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  await dialog.getByRole("button", { name: "Recuperar vaga" }).click();
  await expect(
    dialog.getByRole("combobox", { name: "Estado da vaga", exact: true }),
  ).toHaveValue("TO_REVIEW");
  await dialog
    .getByRole("button", { name: "Registar candidatura", exact: true })
    .click();
  const registration = page.getByRole("dialog", {
    name: "Registar candidatura",
  });
  await registration
    .getByLabel("Nota pessoal")
    .fill("Nota pessoal confidencial");
  await registration
    .getByRole("button", { name: "Adicionar entrevista" })
    .click();
  await registration
    .getByLabel("Data e hora da entrevista 1")
    .fill("2026-12-12T12:00");
  await registration
    .getByRole("button", { name: "Registar candidatura", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Editar candidatura" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Favoritos", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Favoritos", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: alpha.title, exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Remover dos favoritos" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Candidaturas", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Candidaturas", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  const editor = page.getByRole("dialog", { name: alpha.title });
  await expect(editor.getByLabel("Nota pessoal")).toHaveValue(
    "Nota pessoal confidencial",
  );
  await editor
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("INTERVIEW");
  await editor.getByRole("button", { name: "Guardar alterações" }).click();
  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  const history = editor.getByRole("region", {
    name: "Histórico da candidatura",
  });
  await expect(history.getByRole("listitem")).toHaveCount(4);
  await expect(
    history.getByText(
      "Estado alterado de Candidatura enviada para Entrevista.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    history.getByText("Candidatura registada · Candidatura enviada", {
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  expect(observed.length).toBeGreaterThan(0);
  for (const request of observed) {
    const url = new URL(request.url);
    expect(url.origin).toBe("http://127.0.0.1:5174");
    expect([
      "/api/jobs",
      "/api/jobs/" + alpha.id,
      "/api/catalog",
      "/api/temporary",
      "/api/removals",
    ]).toContain(url.pathname);
    expect(
      [...url.searchParams.keys()].every((key) =>
        [
          "view",
          "limit",
          "cursor",
          "q",
          "skill",
          "filters",
          "closures",
        ].includes(key),
      ),
    ).toBe(true);
    if (url.pathname === "/api/catalog") expect(url.search).toBe("");
    expect(request.method).toBe("GET");
    expect(request.body).toBeNull();
  }
  expect(JSON.stringify(observed)).not.toMatch(/Lisboa|Frontend|confidencial/);
  const skills = observed.flatMap(
    ({ url }) => new URL(url).searchParams.get("skill") ?? [],
  );
  expect([...new Set(skills)]).toEqual(["React"]);
});

test("exports workspace, validates replacement, restores and rejects broken imports", async ({
  page,
}) => {
  const outbound: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || request.postData())
      outbound.push(request.url());
  });
  await mockJobs(page);
  await initialize(page);
  await page.getByRole("link", { name: "Definições" }).click();
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  await expect(
    page.getByRole("dialog").getByText(/dados pessoais/),
  ).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descarregar JSON" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^entrevagas-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const path = await download.path();
  const file = page.getByLabel("Ficheiro de cópia de segurança");
  await file.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{ invalid json"),
  });
  await expect(page.getByRole("alert").getByText(/JSON válido/)).toBeVisible();
  await expect(page.getByLabel("Distrito ou cidade")).toHaveValue(
    "Lisboa privada",
  );
  await page.getByRole("button", { name: "Repor espaço" }).click();
  await page
    .getByRole("button", { name: "Eliminar dados deste navegador" })
    .click();
  await expect(
    page.getByRole("heading", { name: "O que procuras?" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Definições" }).click();
  await file.setInputFiles(path);
  const preview = page.getByRole("dialog", {
    name: "Restaurar cópia de segurança?",
  });
  await expect(preview.getByText("Incluído")).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Exportar dados atuais" }),
  ).toBeVisible();
  await preview.getByLabel("Modo de importação").selectOption("replace");
  await preview.getByRole("button", { name: "Confirmar substituição" }).click();
  await expect(page.getByLabel("Distrito ou cidade")).toHaveValue(
    "Lisboa privada",
  );
  expect(outbound).toEqual([]);
});

test("shows an initial network failure and recovers through catalog retry", async ({
  page,
}) => {
  await page.route("**/api/temporary", (route) =>
    route.fulfill({ json: { jobs: [], expiresAt: null } }),
  );
  await page.route("**/api/jobs?**", (route) => route.fulfill({ status: 503 }));
  await initialize(page);
  await expect(
    page.getByRole("alert").getByText("Não foi possível carregar o catálogo."),
  ).toBeVisible();
  await page.unroute("**/api/jobs?**");
  await mockJobs(page);
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("heading", { name: alpha.title })).toBeVisible();
});

for (const width of [1440, 1280, 768, 390, 360]) {
  test(`uses accessible navigation and fits the viewport at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockJobs(page);
    await initialize(page);
    const navigation = page.getByRole("navigation", {
      name: "Navegação principal",
    });
    await expect(
      navigation.getByRole("link", { name: "Visão geral" }),
    ).toHaveAttribute("aria-current", "page");
    for (const label of [
      "Visão geral",
      "Explorar",
      "Candidaturas",
      "Favoritos",
    ]) {
      await expect(
        navigation.getByRole("link", { name: label, exact: true }),
      ).toBeVisible();
    }
    const brand = await page
      .getByRole("img", { name: "EntreVagas", exact: true })
      .boundingBox();
    expect(Math.abs(brand!.x + brand!.width / 2 - width / 2)).toBeLessThan(2);
    await navigation.getByRole("link", { name: "Explorar" }).click();
    await expect(
      page.getByRole("heading", { name: "Explorar vagas" }),
    ).toBeVisible();
    const overflow = async () =>
      page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
    expect(await overflow()).toBe(false);
    const opening = page.getByRole("button", {
      name: alpha.title,
      exact: true,
    });
    await opening.press("Enter");
    const dialog = page.getByRole("dialog", { name: alpha.title });
    await expect(dialog).toBeVisible();
    expect(await overflow()).toBe(false);
    await dialog
      .getByRole("button", { name: "Fechar", exact: true })
      .press("Escape");
    await expect(opening).toBeFocused();
    await page.getByRole("button", { name: "Ativar tema escuro" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await overflow()).toBe(false);
  });
}

test("checks expiry of a favorite on demand without downloading a catalog page", async ({
  page,
}) => {
  await mockJobs(page);
  await initialize(page);
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Explorar" })
    .click();
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: alpha.title }) });
  await row.getByRole("button", { name: "Guardar nos favoritos" }).click();
  await expect(
    row.getByRole("button", { name: "Remover dos favoritos" }),
  ).toBeVisible();
  let catalogRequests = 0;
  let detailRequests = 0;
  await page.route("**/api/jobs?**", (route) => {
    catalogRequests++;
    return route.fulfill({ json: { jobs: [], nextCursor: null } });
  });
  await page.route("**/api/jobs/" + alpha.id, (route) => {
    detailRequests++;
    return route.fulfill({ status: 410 });
  });
  await page.goto("/favoritos");
  await expect(
    page.getByText("Referência guardada", { exact: true }),
  ).toBeVisible();
  expect(catalogRequests).toBe(0);
  expect(detailRequests).toBe(0);
  await page.getByRole("button", { name: alpha.title, exact: true }).click();
  await expect(
    page.getByRole("dialog").getByText(/Esta vaga expirou/),
  ).toBeVisible();
});

test("filters Portuguese workplace geography separately from international remote eligibility", async ({
  page,
}) => {
  await page.route("**/api/catalog", (route) =>
    route.fulfill({ json: { totals: { active: 3, domestic: 2 } } }),
  );
  await page.route("**/api/temporary", (route) =>
    route.fulfill({ json: { jobs: [], expiresAt: null } }),
  );
  await page.route("**/api/jobs?**", (route) =>
    route.fulfill({
      json: {
        jobs: [
          { ...alpha, workModel: "Presencial" },
          beta,
          remote,
          {
            ...alpha,
            id: "test-foreign",
            title: "Sofia On-site",
            country: "BG",
            geographicEligibility: "RESTRICTED",
            workModel: "Presencial",
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await initialize(page);
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Explorar" })
    .click();
  await page.getByRole("button", { name: "Todas as vagas" }).click();
  await expect(
    page.getByText("A mostrar 2 de 2 vagas em Portugal", { exact: true }),
  ).toBeVisible();
  const lookup = (title: string) =>
    page.getByRole("button", { name: title, exact: true });
  const district = page.getByRole("combobox", {
    name: "Distrito ou região autónoma",
    exact: true,
  });
  const municipality = page.getByRole("combobox", {
    name: "Concelho",
    exact: true,
  });
  await expect(municipality).toBeDisabled();
  await district.selectOption("Lisboa");
  await municipality.selectOption("Lisboa");
  await expect(lookup(alpha.title)).toBeVisible();
  await expect(lookup(beta.title)).toHaveCount(0);
  await page
    .getByRole("checkbox", {
      name: "Remoto internacional disponível em Portugal",
    })
    .check();
  await expect(lookup(remote.title)).toHaveCount(0);
  await district.selectOption("Porto");
  await expect(municipality).toHaveValue("");
  await expect(lookup(beta.title)).toBeVisible();
  await district.selectOption("");
  await expect(lookup(remote.title)).toBeVisible();
  await expect(
    page.getByText("Remoto internacional · Disponível em Portugal", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(lookup("Sofia On-site")).toHaveCount(0);

  await page.unroute("**/api/temporary");
  await page.route("**/api/temporary", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.reload();
  await expect(page.locator(".partial-catalog summary")).toBeVisible();
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Fonte", exact: true })
    .selectOption("fixture");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(
    page.getByText("A mostrar 2 de 2 vagas", { exact: true }),
  ).toBeVisible();
});

test("discards expired Bons metadata from the view while retaining the workspace reference", async ({
  page,
}) => {
  await page.clock.install();
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  await page.route("**/api/temporary", async (route) => {
    const current = await page.evaluate(() => Date.now());
    await route.fulfill({
      json:
        current < Date.parse(expiresAt)
          ? { jobs: [{ ...temporary, temporaryUntil: expiresAt }], expiresAt }
          : { jobs: [], expiresAt: null },
    });
  });
  await page.route("**/api/jobs?**", (route) =>
    route.fulfill({ json: { jobs: [alpha], nextCursor: null } }),
  );
  await initialize(page);
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Explorar" })
    .click();
  await page.getByRole("button", { name: "Todas as vagas" }).click();
  await page
    .getByRole("button", { name: temporary.title, exact: true })
    .click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Guardada", exact: true }),
  ).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(
    page.getByRole("dialog", { name: "Vaga acompanhada" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Consultar anúncio original" }),
  ).toHaveCount(0);
});
