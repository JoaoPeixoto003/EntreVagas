import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { alpha, beta } from "../fixtures/jobs";

export async function initialize(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "A tua procura de emprego, num único lugar.",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Começar" }).click();
  await page
    .getByRole("button", { name: "Tecnologia e IT", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Funções que procuras (opcional)" })
    .fill("Frontend");
  await page
    .getByRole("textbox", { name: "Funções que procuras (opcional)" })
    .press("Enter");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "React", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page
    .getByRole("textbox", { name: "Distrito ou cidade" })
    .fill("Lisboa privada");
  await page.getByRole("button", { name: "Remoto", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Lisboa privada · Remoto")).toBeVisible();
  await page.getByRole("button", { name: "Criar o meu espaço" }).click();
  await expect(
    page.getByRole("heading", { name: "O teu próximo passo.", exact: true }),
  ).toBeVisible();
}

export async function mockJobs(page: Page) {
  await page.route("**/api/catalog", (route) =>
    route.fulfill({ json: { totals: { active: 2, domestic: 2 } } }),
  );
  await page.route("**/api/temporary", (route) =>
    route.fulfill({ json: { jobs: [], expiresAt: null } }),
  );
  await page.route("**/api/jobs?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const search = params.get("q");
    if (search) {
      const normalize = (value: string) =>
        value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      return route.fulfill({
        json: {
          jobs: [alpha, beta].filter(({ title }) =>
            normalize(title).includes(normalize(search)),
          ),
          nextCursor: null,
        },
      });
    }
    return route.fulfill({
      json: params.has("cursor")
        ? { jobs: [beta], nextCursor: null }
        : { jobs: [alpha], nextCursor: "fixture-page-2" },
    });
  });
  await page.route("**/api/jobs/" + alpha.id, (route) =>
    route.fulfill({ json: alpha }),
  );
}
