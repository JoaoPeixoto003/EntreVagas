import { catalogFilters } from "@entrevagas/shared/catalog-query";
import type { Filters } from "./filters";

export function catalogSearchRequest(query: string, filters?: Filters) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (!filters) return params.toString();
  if (filters.skill.trim()) params.set("skill", filters.skill.trim());
  const choices = (values: string[] | undefined, value: string) =>
    values?.length ? [...new Set(values)].sort() : value ? [value] : undefined;
  const publicFilters = catalogFilters.parse({
    domestic: filters.international ? undefined : true,
    category: choices(filters.categories, filters.category),
    model: choices(filters.models, filters.model),
    experience: choices(filters.experienceLevels, filters.experience),
    employment: choices(filters.employmentTypes, filters.employment),
    district: filters.district || undefined,
    city: filters.municipality || undefined,
    contract: filters.contract || undefined,
    sector: choices(undefined, filters.sector),
    source: choices(filters.sources, filters.source),
    days: Number(filters.days) || undefined,
    deadline: Number(filters.deadline) || undefined,
    salary: Number(filters.salary) || undefined,
  });
  const json = JSON.stringify(publicFilters);
  if (json !== "{}") params.set("filters", json);
  return params.toString();
}
