import { expect, test } from "@playwright/test";
import { alpha, remote } from "../fixtures/jobs";
import { initialize, mockJobs } from "./setup-workspace";

test("keeps Remote OK in the international view and attributes the original advert", async ({
  page,
}) => {
  const url = "https://remoteok.com/remote-jobs/remote-backend-example-1234";
  const advert = {
    ...remote,
    id: "remoteok--1234",
    title: "Backend Developer · Remote OK",
    applicationUrl: url,
    sourceUrl: url,
    sourceReferences: [
      {
        sourceId: "remoteok",
        sourceName: "Remote OK",
        externalId: "1234",
        url,
      },
    ],
  };
  await mockJobs(page);
  await page.route("**/api/jobs?**", (route) =>
    route.fulfill({ json: { jobs: [alpha, advert], nextCursor: null } }),
  );
  await initialize(page);
  await page.goto("/explorar");
  const urlLink = page.getByRole("link", { name: "Remote OK", exact: true });
  await expect(
    page.getByRole("button", { name: alpha.title, exact: true }),
  ).toBeVisible();
  await expect(urlLink).toHaveCount(0);
  await page
    .getByRole("checkbox", {
      name: "Remoto internacional disponível em Portugal",
    })
    .check();
  await expect(urlLink).toHaveAttribute("href", url);
  await expect(urlLink).toHaveAttribute("rel", "noopener noreferrer");
  await page.getByRole("button", { name: advert.title, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("link", { name: "Consultar anúncio original" }),
  ).toHaveAttribute("href", url);
  await expect(dialog.getByRole("link", { name: "Remote OK" })).toHaveAttribute(
    "href",
    url,
  );
});
