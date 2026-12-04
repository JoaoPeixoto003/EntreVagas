import { expect, test } from "@playwright/test";

test("reveals the landing hero once per tab session and clears motion on interaction", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({
    colorScheme: "dark",
    reducedMotion: "no-preference",
  });
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) apiRequests.push(pathname);
  });

  await page.goto("/");
  const hero = page.getByRole("region", {
    name: "A tua procura de emprego, num único lugar.",
  });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(hero).toHaveAttribute("data-intro", "true");
  const stages = await hero
    .locator(".landing-tagline, h1 span, form, ul, .landing-actions")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { animationName, animationDelay, animationDuration } =
          getComputedStyle(element);
        return {
          animationName,
          delay: parseFloat(animationDelay),
          duration: parseFloat(animationDuration),
        };
      }),
    );
  expect(stages).toHaveLength(6);
  expect(
    stages.every(({ animationName }) => animationName === "landing-reveal"),
  ).toBe(true);
  const delays = stages.map(({ delay }) => delay);
  expect(delays).toEqual([...new Set(delays)].sort((a, b) => a - b));
  const end = Math.max(
    ...stages.map(({ delay, duration }) => delay + duration),
  );
  expect(end).toBeGreaterThanOrEqual(0.8);
  expect(end).toBeLessThanOrEqual(1.1);

  const search = hero.getByRole("searchbox");
  await search.focus();
  await expect(hero).not.toHaveAttribute("data-intro");
  await expect(hero.getByRole("search")).toHaveCSS("opacity", "1");
  await expect(search).toBeFocused();
  expect(apiRequests).toEqual([]);

  await hero
    .getByRole("link", { name: "Como são guardados os teus dados?" })
    .click();
  await expect(page).toHaveURL(/\/privacidade$/);
  await page.getByRole("link", { name: "EntreVagas, início" }).click();
  await expect(hero).toBeVisible();
  await expect(hero).not.toHaveAttribute("data-intro");
  await page.reload();
  await expect(hero.getByRole("search")).toHaveCSS("animation-name", "none");
});

test("shows the full hero immediately with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const search = page.getByRole("search");
  await expect(search).toHaveCSS("animation-name", "none");
  await expect(search).toHaveCSS("opacity", "1");
  await expect(page.getByRole("link", { name: "Começar" })).toBeVisible();
});
