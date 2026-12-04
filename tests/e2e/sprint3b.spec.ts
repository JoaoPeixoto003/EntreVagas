import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mockJobs, initialize } from "./setup-workspace";
import { alpha } from "../fixtures/jobs";

const screenshots = "artifacts/sprint3b/";
const capture = (page: Page, name: string) =>
  page.screenshot({
    path: screenshots + name + ".png",
    animations: "disabled",
  });
const nav = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name, exact: true });
const selectDialog = (page: Page) => page.getByRole("dialog");
const manualName = "Coordenadora QA — oportunidade local";
const manualCompany = "Empresa de demonstração";

function observeRequests(page: Page) {
  const relevant: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().includes("/api/") ||
      !request.url().startsWith("http://127.0.0.1:5174/")
    )
      relevant.push(
        request.method() +
          " " +
          request.url() +
          " " +
          (request.postData() ?? ""),
      );
  });
  return relevant;
}

test("manages URL-free local opportunities, interviews and actions, and exports CSV without sending private data", async ({
  page,
}) => {
  const relevant = observeRequests(page);
  await page.setViewportSize({ width: 1440, height: 980 });
  await mockJobs(page);
  await initialize(page);
  await nav(page, "Candidaturas").click();
  await page.getByRole("button", { name: "Adicionar oportunidade" }).click();
  const dialog = selectDialog(page);
  await expect(
    dialog.getByRole("heading", { name: "Adicionar oportunidade" }),
  ).toBeVisible();
  await dialog.getByLabel("Cargo", { exact: true }).fill(manualName);
  await dialog.getByLabel("Empresa", { exact: true }).fill(manualCompany);
  await dialog
    .getByLabel("URL do anúncio (opcional)")
    .fill("javascript:alert(1)");
  await dialog
    .getByRole("button", { name: "Guardar oportunidade", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("HTTP ou HTTPS");
  await dialog.getByLabel("URL do anúncio (opcional)").clear();
  await dialog.getByLabel("Ao guardar").selectOption("favorite");
  await capture(page, "03-formulario-oportunidade");
  await dialog
    .getByRole("button", { name: "Guardar oportunidade", exact: true })
    .click();
  await nav(page, "Favoritos").click();
  await expect(
    page.getByRole("heading", { name: "Favoritos", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: `Detalhes de ${manualName}`, exact: true })
    .click();
  await expect(dialog).toHaveAccessibleDescription(
    manualCompany + " · Adicionada manualmente",
  );
  await expect(
    dialog.getByRole("link", { name: "Consultar anúncio original" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Editar oportunidade" }).click();
  await dialog.getByLabel("Cargo").fill(manualName + " revista");
  await dialog.getByRole("button", { name: "Guardar alterações" }).click();
  await page
    .getByRole("button", { name: manualName + " revista", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Registar candidatura", exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "Nota pessoal", exact: true })
    .fill('=Nota QA; "edição"\nLinha 2');
  await dialog.getByRole("button", { name: "Adicionar entrevista" }).click();
  await dialog
    .getByLabel("Data e hora da entrevista 1")
    .fill("2026-12-19T15:00");
  await dialog
    .getByLabel("Tipo da entrevista 1")
    .selectOption("Entrevista técnica");
  await dialog.getByLabel("Ação a realizar").fill("Enviar documentação QA");
  await dialog
    .getByLabel("Data e hora do próximo passo")
    .fill("2026-12-17T14:00");
  await capture(page, "05-gestao-entrevistas");
  await dialog
    .getByRole("button", { name: "Registar candidatura", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Editar candidatura" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await nav(page, "Candidaturas").click();
  await page
    .getByRole("heading", { name: manualName + " revista", exact: true })
    .getByRole("button")
    .click();
  await dialog
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("INTERVIEW");
  await dialog.getByRole("button", { name: "Guardar alterações" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await page
    .getByRole("heading", { name: manualName + " revista", exact: true })
    .getByRole("button")
    .click();
  await expect(
    dialog.getByText("Entrevista agendada.", { exact: false }),
  ).toBeVisible();
  await expect(
    dialog.getByText("Estado alterado de Candidatura enviada para Entrevista."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("textbox", { name: "Nota pessoal", exact: true }),
  ).toHaveValue('=Nota QA; "edição"\nLinha 2');
  await dialog
    .getByRole("heading", { name: "Histórico", exact: true })
    .scrollIntoViewIfNeeded();
  await capture(page, "04-detalhes-e-historico");
  await page.setViewportSize({ width: 390, height: 870 });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page
    .getByRole("heading", { name: manualName + " revista", exact: true })
    .getByRole("button")
    .click();
  await capture(page, "10-candidatura-mobile");
  await page.keyboard.press("Escape");
  await page
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("interviews");
  await page
    .getByRole("button", { name: "Exportar candidaturas (CSV)" })
    .click();
  await dialog.getByLabel("Candidaturas a exportar").selectOption("filtered");
  await expect(dialog.getByRole("status")).toContainText("1 candidatura");
  await capture(page, "08-opcoes-csv");
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Descarregar CSV" }).click();
  const csv = await readFile(await (await downloadPromise).path(), "utf8");
  expect(csv).toContain(manualName + " revista");
  expect(csv).not.toContain("Nota QA");
  await nav(page, "Visão geral").click();
  await expect(
    page.getByRole("heading", { name: "Próximos passos" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Enviar documentação QA" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fechar notificação" }).click();
  await capture(page, "09-dashboard-mobile");
  expect(relevant.length).toBeGreaterThan(0);
  expect(
    relevant.every((request) =>
      /^GET http:\/\/127\.0\.0\.1:5174\/api\/(jobs\?|(?:temporary|removals)\s)/.test(
        request,
      ),
    ),
  ).toBe(true);
  expect(relevant.join("\n")).not.toMatch(
    /manual-|documenta|oportunidade|Nota|javascript|confidencial/,
  );
});

test("reapplies saved search criteria, manages variants and keeps dashboard links local", async ({
  page,
}) => {
  const relevant = observeRequests(page);
  await page.setViewportSize({ width: 1440, height: 980 });
  await mockJobs(page);
  await initialize(page);
  await expect(
    page.getByRole("heading", { name: "Recomendações para ti" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: alpha.title, exact: true }),
  ).toBeVisible();
  await nav(page, "Explorar").click();
  await page.getByRole("button", { name: "Todas as vagas" }).click();
  await page.getByLabel("Pesquisar vagas").fill("Frontend");
  await page.getByLabel("Distrito ou região autónoma").selectOption("Lisboa");
  await page
    .getByRole("combobox", { name: "Concelho", exact: true })
    .selectOption("Lisboa");
  await page
    .getByRole("combobox", { name: "Ordenar", exact: true })
    .selectOption("match");
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  const dialog = selectDialog(page);
  await dialog.getByText("Selecionar várias opções").click();
  await dialog
    .getByRole("group", { name: "Modelos de trabalho" })
    .getByLabel("Remoto")
    .check();
  await dialog
    .getByRole("group", { name: "Modelos de trabalho" })
    .getByLabel("Híbrido")
    .check();
  await dialog.getByLabel("Competência", { exact: true }).fill("React");
  await dialog.getByRole("button", { name: "Aplicar filtros" }).click();
  await page.getByRole("button", { name: "Guardar pesquisa" }).click();
  await dialog.getByLabel("Nome da pesquisa").fill("Frontend localizado QA");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByLabel("Nome da pesquisa")).toBeHidden();
  await page.reload();
  await page
    .getByRole("button", { name: "Pesquisas guardadas", exact: true })
    .click();
  await expect(
    dialog.getByText("Frontend localizado QA", { exact: true }),
  ).toBeVisible();
  await capture(page, "02-pesquisas-guardadas");
  await dialog.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page.getByLabel("Pesquisar vagas")).toHaveValue("Frontend");
  await expect(
    page.getByRole("combobox", { name: "Concelho", exact: true }),
  ).toHaveValue("Lisboa");
  await expect(
    page.getByRole("combobox", { name: "Ordenar", exact: true }),
  ).toHaveValue("match");
  await expect(
    page.getByLabel("Remoto internacional disponível em Portugal"),
  ).not.toBeChecked();
  await expect(page.getByText(/Modelos .*Remoto.*Híbrido/)).toBeVisible();
  await page.getByLabel("Pesquisar vagas").fill("React");
  await expect(page.getByText(/Alterada/)).toBeVisible();
  await page.getByRole("button", { name: "Atualizar filtros" }).click();
  await dialog.getByRole("button", { name: "Confirmar atualização" }).click();
  await page
    .getByRole("button", { name: "Pesquisas guardadas", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Mudar nome" }).click();
  await dialog.getByLabel("Nome da pesquisa").fill("React Lisboa QA");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await page
    .getByRole("button", { name: "Pesquisas guardadas", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Duplicar", exact: true }).click();
  const copy = dialog
    .getByRole("listitem")
    .filter({ hasText: "React Lisboa QA (cópia)" });
  await copy.getByRole("button", { name: "Eliminar", exact: true }).click();
  await dialog.getByRole("button", { name: "Confirmar eliminação" }).click();
  await nav(page, "Visão geral").click();
  await expect(
    page.getByRole("heading", { name: "As tuas pesquisas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fechar notificação" }).click();
  await capture(page, "01-dashboard");
  await page
    .getByRole("link", { name: "React Lisboa QA", exact: true })
    .click();
  await expect(page.getByLabel("Pesquisar vagas")).toHaveValue("React");
  expect(new URL(page.url()).search).toBe("");
  expect(relevant.length).toBeGreaterThan(0);

  for (const request of relevant) {
    const [method, rawUrl, ...body] = request.split(" ");
    const url = new URL(rawUrl);

    expect(method).toBe("GET");
    expect(url.origin).toBe("http://127.0.0.1:5174");
    expect([
      "/api/catalog",
      "/api/jobs",
      "/api/temporary",
      "/api/removals",
    ]).toContain(url.pathname);
    expect(body.join(" ")).toBe("");

    const values = [...url.searchParams.values()].join("\n");

    expect(values).not.toMatch(/Frontend localizado QA|React Lisboa QA/);
    if (url.pathname === "/api/catalog") expect(url.search).toBe("");

    if (url.pathname === "/api/jobs") {
      const allowed = [
        "q",
        "skill",
        "filters",
        "view",
        "closures",
        "limit",
        "cursor",
      ];

      for (const key of url.searchParams.keys()) {
        expect(allowed).toContain(key);
      }

      if (url.searchParams.has("q")) {
        expect(["Frontend", "React"]).toContain(url.searchParams.get("q"));
      }

      if (url.searchParams.has("skill")) {
        expect(url.searchParams.get("skill")).toBe("React");
      }
    }
  }
});

test("previews, resolves and repeatedly combines a workspace backup, retaining local data on validation failure", async ({
  page,
}) => {
  const relevant = observeRequests(page);
  await page.setViewportSize({ width: 1440, height: 980 });
  await mockJobs(page);
  await initialize(page);
  await nav(page, "Candidaturas").click();
  await page.getByRole("button", { name: "Adicionar oportunidade" }).click();
  const dialog = selectDialog(page);
  await dialog
    .getByLabel("Cargo", { exact: true })
    .fill("Gestão de armazém QA");
  await dialog.getByLabel("Empresa", { exact: true }).fill(manualCompany);
  await dialog.getByLabel("Ao guardar").selectOption("application");
  await dialog.getByRole("button", { name: "Guardar oportunidade" }).click();
  await page.getByRole("link", { name: "Definições" }).click();
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  const downloaded = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Descarregar JSON" }).click();
  const file = await (await downloaded).path();
  const backup = JSON.parse(await readFile(file, "utf8"));
  expect(backup.version).toBe(2);
  expect(backup.manualJobs).toHaveLength(1);
  backup.applications[0].note = "Nota importada de demonstração";
  backup.applications[0].updatedAt = "2026-12-30T10:00:00.000Z";
  const input = page.getByLabel("Ficheiro de cópia de segurança");
  const choose = () =>
    input.setInputFiles({
      name: "Outro espaço.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
  await choose();
  await expect(dialog.getByLabel("Modo de importação")).toHaveValue("");
  await capture(page, "06-previsualizacao-backup");
  await dialog.getByLabel("Modo de importação").selectOption("merge");
  await expect(
    dialog.getByRole("button", { name: "Confirmar combinação" }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Nota a conservar para Gestão de armazém QA")
    .selectOption("imported");
  await dialog
    .getByRole("group", { name: /Notas em conflito/ })
    .scrollIntoViewIfNeeded();
  await capture(page, "07-conflito-backup");
  await dialog.getByRole("button", { name: "Confirmar combinação" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Dados combinados." }),
  ).toBeVisible();
  await choose();
  await dialog.getByLabel("Modo de importação").selectOption("merge");
  await expect(dialog.getByLabel(/Nota a conservar/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Confirmar combinação" }).click();
  await expect(dialog).toHaveCount(0);
  await input.setInputFiles({
    name: "Inválido.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":3}'),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "versão" }),
  ).toBeVisible();
  await nav(page, "Candidaturas").click();
  await expect(
    page.getByRole("heading", { name: "1 candidatura", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("heading", { name: "Gestão de armazém QA", exact: true })
    .getByRole("button")
    .click();
  await expect(
    dialog.getByRole("textbox", { name: "Nota pessoal", exact: true }),
  ).toHaveValue("Nota importada de demonstração");
  await expect(
    dialog
      .getByRole("region", { name: "Histórico da candidatura" })
      .getByRole("listitem"),
  ).toHaveCount(1);
  expect(relevant.join("\n")).not.toMatch(
    /Nota|armaz|manual-|Privada|importad/,
  );
});

for (const width of [1440, 1280, 768, 390, 360]) {
  test(`keeps Sprint 3B dialogs inside a ${width}px viewport`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await mockJobs(page);
    await initialize(page);
    await nav(page, "Candidaturas").click();
    await page.getByRole("button", { name: "Adicionar oportunidade" }).click();
    await expect(
      selectDialog(page).getByLabel("Cargo", { exact: true }),
    ).toBeVisible();
    const fits = () =>
      page.evaluate(() => {
        const dialog = document.querySelector("[role=dialog]");
        return (
          document.documentElement.scrollWidth <= innerWidth &&
          !!dialog &&
          dialog.scrollWidth <= dialog.clientWidth
        );
      });
    expect(await fits()).toBe(true);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Ativar tema escuro" }).click();
    await page
      .getByRole("button", { name: "Exportar candidaturas (CSV)" })
      .click();
    await expect(
      selectDialog(page).getByRole("heading", {
        name: "Exportar candidaturas (CSV)",
      }),
    ).toBeVisible();
    expect(await fits()).toBe(true);
  });
}
