import { publishCatalogStatisticsSql } from "../apps/worker/src/repositories/catalog-statistics";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyRoleCategory } from "../apps/worker/src/normalization/classification";
import type { JobContent } from "@entrevagas/shared";

function d1(option: string, value: string) {
  return JSON.parse(
    execFileSync(
      "npm",
      [
        "exec",
        "--",
        "wrangler",
        "d1",
        "execute",
        "DB",
        "--local",
        "--json",
        option,
        value,
      ],
      {
        cwd: fileURLToPath(new URL("../apps/worker/", import.meta.url)),
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      },
    ),
  );
}
const quote = (value: string | null) =>
  value === null ? "NULL" : "'" + value.replaceAll("'", "''") + "'";
const [result] = d1(
  "--command",
  `SELECT j.id, json_extract(j.content,'$.title') AS title,
  json_extract(j.content,'$.category') AS category FROM jobs j
  WHERE EXISTS (SELECT 1 FROM job_sources s
    WHERE s.job_id=j.id AND s.status='ACTIVE' AND s.source_id='okemprego')
    ORDER BY j.id`,
);
if (!result?.success || !Array.isArray(result.results))
  throw new Error("Falha na leitura do D1 local.");
const rows: { id: string; title: string; category: JobContent["category"] }[] =
  result.results;
const updates = rows.flatMap(({ id, title, category }) => {
  const next = classifyRoleCategory(title, category);
  if (next === category) return [];
  return [
    {
      title,
      before: category,
      after: next,
      sql: `UPDATE jobs SET content=json_set(content,'$.category',${quote(next)})
    WHERE id=${quote(id)} AND json_extract(content,'$.category') IS ${quote(category)}
    AND json_extract(content,'$.title')=${quote(title)};`,
    },
  ];
});
const apply = process.argv.includes("--apply");
if (apply && updates.length) {
  const directory = mkdtempSync(join(tmpdir(), "entrevagas-categories-"));
  try {
    const file = join(directory, "update.sql");
    writeFileSync(
      file,
      [
        ...updates.map(({ sql }) => sql),
        publishCatalogStatisticsSql + ";",
      ].join("\n"),
    );
    const results = d1("--file", file);
    if (!Array.isArray(results) || results.some((item) => !item.success))
      throw new Error("Falha na atualização do D1 local.");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
console.log(
  JSON.stringify(
    {
      reviewed: rows.length,
      changed: updates.length,
      apply,
      samples: updates
        .filter(({ after }) => !!after)
        .slice(0, 20)
        .map(({ title, before, after }) => ({ title, before, after })),
    },
    null,
    2,
  ),
);
