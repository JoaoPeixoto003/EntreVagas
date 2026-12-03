import type { CatalogFilters } from "@entrevagas/shared/catalog-query";
import { normalizeText } from "@entrevagas/shared";

export function catalogQuery(
  filters: CatalogFilters,
  now: string,
  q?: string,
  skill?: string,
) {
  const conditions: string[] = [];
  const values: (string | number)[] = [];
  const where = (sql: string, value: string | number) => {
    conditions.push(sql);
    values.push(value);
  };
  const expression = (field: string) => `json_extract(j.content,'$.${field}')`;
  const choices = (field: string, options?: string[]) => {
    if (!options?.length) return;
    const column = expression(field);
    const known = options.filter((option) => option !== "unknown");
    const fragments: string[] = [];
    if (known.length) {
      fragments.push(`${column} IN (${known.map(() => "?").join(",")})`);
      values.push(...known);
    }
    if (options.includes("unknown")) fragments.push(`${column} IS NULL`);
    conditions.push(`(${fragments.join(" OR ")})`);
  };
  choices("category", filters.category);
  choices("workModel", filters.model);
  choices("experienceLevel", filters.experience);
  choices("employmentType", filters.employment);
  choices("sector", filters.sector);
  if (filters.district) where(`${expression("district")}=?`, filters.district);
  if (filters.city) where(`${expression("city")}=?`, filters.city);
  if (filters.contract) choices("contractType", [filters.contract]);
  if (filters.source?.length)
    where(
      "EXISTS (SELECT 1 FROM job_sources ref WHERE ref.job_id=j.id AND ref.source_id IN (SELECT value FROM json_each(?)))",
      JSON.stringify(filters.source),
    );
  const day = 86_400_000;
  if (filters.days)
    where(
      `${expression("publishedAt")}>=?`,
      new Date(Date.parse(now) - filters.days * day).toISOString(),
    );
  if (filters.deadline)
    where(
      "j.expires_at<=?",
      new Date(Date.parse(now) + filters.deadline * day).toISOString(),
    );
  if (filters.salary)
    where(
      `${expression("salaryCurrency")}='EUR' AND ${expression("salaryPeriod")}='ano'
      AND coalesce(${expression("salaryMin")},${expression("salaryMax")})>=?`,
      filters.salary,
    );
  const tokens = (value: string) =>
    normalizeText(value).match(/[\p{L}\p{N}+#]+/gu) ?? [];
  const terms = tokens(q ?? "").map((term) => `"${term}"*`);
  const skillTerms = (skill ?? "")
    .split(",")
    .map(tokens)
    .filter((part) => part.length)
    .map((part) => `skills:"${part.join(" ")}"`);
  const match = [...terms, ...skillTerms].join(" AND ");
  if ((q?.trim() && !terms.length) || (skill?.trim() && !skillTerms.length))
    conditions.push("0");
  return {
    conditions: conditions.length ? "AND " + conditions.join(" AND ") : "",
    values,
    match,
  };
}
