import { expect, test } from "@playwright/test";
import { alpha, beta } from "../fixtures/jobs";
import { initialize, mockJobs } from "./setup-workspace";

test("defaults to the profile, switches to the complete catalog and reacts to a profile edit", async ({
  page,
}) => {
  await mockJobs(page);
  await initialize(page);
  await expect(
    page.getByRole("link", { name: /^1 Por analisar/ }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Explorar" })
    .click();
  const first = page.getByRole("button", { name: alpha.title, exact: true });
  const second = page.getByRole("button", { name: beta.title, exact: true });
  await expect(
    page.getByRole("button", { name: "Para ti", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(first).toBeVisible();
  await expect(second).toHaveCount(0);
  await page.getByRole("button", { name: "Todas as vagas" }).click();
  await expect(second).toHaveCount(0);
  await page.getByRole("button", { name: "Carregar mais" }).click();
  await expect(second).toBeVisible();
  await page.reload();
  await expect(second).toHaveCount(0);
  await page.getByRole("button", { name: "Carregar mais" }).click();
  await expect(second).toBeVisible();
  await page
    .getByRole("button", { name: "Aplicar preferências do perfil" })
    .click();
  await expect(second).toHaveCount(0);
  await page.getByRole("link", { name: "Definições" }).click();
  await page
    .getByRole("button", { name: "Tecnologia e IT", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Finanças e contabilidade", exact: true })
    .click();
  await page.getByRole("button", { name: "Remoto", exact: true }).click();
  await page
    .getByRole("button", { name: "Guardar preferências", exact: true })
    .click();
  await expect(page.getByText("Preferências guardadas.")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Explorar" })
    .click();
  await expect(second).toHaveCount(0);
  await page.getByRole("button", { name: "Carregar mais" }).click();
  await expect(second).toBeVisible();
  await expect(first).toHaveCount(0);
  if (process.env.SPRINT4_CAPTURE === "1") {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.screenshot({
      path: "artifacts/sprint4/profile-first/explore-mobile.png",
    });
  }
});
