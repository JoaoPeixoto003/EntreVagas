import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { initialize, mockJobs } from "./setup-workspace";
import { alpha } from "../fixtures/jobs";

const email = "mailto:contacto@entrevagas.app";

test("the legal routes deep link, display the official contact and fit 320px in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  for (const [path, title] of [
    ["/privacidade", "Privacidade"],
    ["/termos", "Termos de utilização"],
    ["/sobre", "Sobre o EntreVagas"],
    ["/fontes", "Fontes"],
  ]) {
    await page.goto(path);
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
      "href",
      `https://entrevagas.app${path}`,
    );
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    if (path === "/privacidade" || path === "/termos")
      await expect(page.locator("main")).toContainText(
        "João Miguel Maneta Peixoto",
      );
    if (path === "/privacidade") {
      await expect(page.locator("main")).toContainText("no máximo um mês");
      await expect(page.locator("main")).toContainText("dois meses adicionais");
      await expect(page.locator("main")).toContainText("durante 90 dias");
    }
    if (path === "/termos") {
      await expect(page.locator("main")).toContainText(
        "página indicada pela fonte original",
      );
      await expect(page.locator("main")).toContainText(
        "extrair dados de forma automatizada sem autorização aplicável",
      );
    }
    await expect(page.locator(`main a[href="${email}"]`).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page.goto("/privacidade");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations.map(({ id }) => id)).toEqual([]);
  await page.goto("/inexistente");
  await expect(
    page.getByRole("heading", { name: "Página não encontrada" }),
  ).toBeVisible();
});

test("redacts an open advert after a removal refresh and preserves its favorite", async ({
  page,
}) => {
  let ids: string[] = [];
  await page.route("**/api/removals", (route) =>
    route.fulfill({ json: { ids } }),
  );
  await mockJobs(page);
  await initialize(page);
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Explorar" })
    .click();
  const row = page
    .getByRole("listitem")
    .filter({
      has: page.getByRole("button", { name: alpha.title, exact: true }),
    });
  await row.getByRole("button", { name: "Guardar nos favoritos" }).click();
  await expect(
    row.getByRole("button", { name: "Remover dos favoritos" }),
  ).toBeVisible();
  await row.getByRole("button", { name: alpha.title, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: alpha.title }),
  ).toBeVisible();
  ids = [alpha.id];
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(
    dialog.getByRole("heading", { name: "Anúncio retirado", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Consultar anúncio original" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Favoritos" })
    .click();
  await expect(
    page.getByRole("button", { name: "Anúncio retirado", exact: true }),
  ).toBeVisible();
});

test("confirms local workspace deletion in an isolated browser", async ({
  page,
}) => {
  await mockJobs(page);
  await initialize(page);
  await page.getByRole("link", { name: "Definições" }).click();
  await page.getByRole("button", { name: "Repor espaço" }).click();
  await page
    .getByRole("button", { name: "Eliminar dados deste navegador" })
    .click();
  await expect(
    page.getByRole("heading", { name: "O que procuras?" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "O que procuras?" }),
  ).toBeVisible();
});
