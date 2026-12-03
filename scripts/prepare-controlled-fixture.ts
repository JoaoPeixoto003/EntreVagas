import { createHash, randomUUID } from "node:crypto";
import { jobContent } from "@entrevagas/shared";
import { comparableJobKey } from "../apps/worker/src/deduplication/identity";
import { publishCatalogStatisticsSql } from "../apps/worker/src/repositories/catalog-statistics";

const pass = process.argv[2];
if (!["initial", "refresh", "incomplete"].includes(pass))
  throw new Error("Usa initial, refresh ou incomplete.");
const now = new Date();
const posted = now.toISOString();
const expiresAt = new Date(now.getTime() + 180_000).toISOString();
const token = randomUUID();
const jobs = pass === "refresh" ? [2, 3] : [1, 2];
const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const items = jobs.map((id) => {
  const title =
    id === 1 ? "Vaga sintética de curta duração" : `Vaga sintética ${id}`;
  const sourceUrl = `https://example.invalid/ensaio-entrevagas/${id}`;
  const content = jobContent.parse({
    title,
    companyName: "Entidade sintética",
    category: "Tecnologia e IT",
    sector: null,
    country: "PT",
    district: "Lisboa",
    city: "Lisboa",
    locationLabel: "Lisboa",
    geographicEligibility: "CONFIRMED",
    workModel: "Híbrido",
    employmentType: null,
    experienceLevel: null,
    skills: [],
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    descriptionExcerpt: null,
    publishedAt: posted,
    expiresAt: pass === "initial" && id === 1 ? expiresAt : null,
    sourceUrl,
    applicationUrl: sourceUrl,
  });
  return [
    `okemprego--ensaio${id}`,
    `ensaio${id}`,
    sourceUrl,
    JSON.stringify(content),
    comparableJobKey(content),
  ];
});
const payload = JSON.stringify(items);
const digest = createHash("sha256").update(payload).digest("hex");
console.log(
  `INSERT INTO okemprego_stage VALUES (${quote(token)},0,${quote(payload)},${quote(posted)});`,
);
console.log(
  `INSERT INTO okemprego_publish VALUES (${quote(token)},${quote(posted)},${quote(posted)},${quote(digest)},${items.length},${items.length + (pass === "incomplete" ? 1 : 0)});`,
);
console.log(publishCatalogStatisticsSql + ";");
