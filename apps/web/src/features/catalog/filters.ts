import {
  geographicScope,
  matchesPortugueseLocation,
  normalizeText,
} from "@entrevagas/shared";
import type { Job } from "@entrevagas/shared";
import type { WorkspaceSnapshot } from "../../storage/opportunity";
import { experience } from "../matching/match";
import type { Match } from "../matching/match";

import type { SearchFilters } from "../../storage/search-schema";

export type Filters = SearchFilters;
export const defaultFilters: Filters = {
  query: "",
  category: "",
  district: "",
  municipality: "",
  international: false,
  model: "",
  experience: "",
  employment: "",
  contract: "",
  sector: "",
  source: "",
  days: "",
  deadline: "",
  salary: "",
  match: "",
  skill: "",
  sort: "recent",
};

const collator = new Intl.Collator("pt-PT");
const same = (
  value: string | null,
  filter: string,
  selected?: readonly string[],
) =>
  selected?.length
    ? selected.includes(value ?? "unknown")
    : !filter || (filter === "unknown" ? value === null : value === filter);

export function visibleInPortugal(job: Job, international: boolean) {
  const scope = geographicScope(job);
  return (
    job.geographicEligibility !== "RESTRICTED" &&
    (scope === "PORTUGAL_DOMESTIC" ||
      (international &&
        scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE" &&
        job.geographicEligibility === "CONFIRMED"))
  );
}

export function comparableSalary(job: Job) {
  return job.salaryCurrency === "EUR" && job.salaryPeriod === "ano"
    ? (job.salaryMin ?? job.salaryMax)
    : null;
}

type SearchRow = {
  job?: Job;
  snapshot: WorkspaceSnapshot;
  match?: Match;
  publicTextMatched?: boolean;
};
const searchText = new WeakMap<
  object,
  { title: string; skills: Set<string> }
>();
function searchable(row: SearchRow) {
  const prior = searchText.get(row.snapshot);
  if (prior) return prior;
  const skills = (row.job?.skills ?? []).map(normalizeText);
  const value = {
    title: normalizeText(
      [row.snapshot.title, row.snapshot.companyName, ...skills].join(" "),
    ),
    skills: new Set(skills),
  };
  searchText.set(row.snapshot, value);
  return value;
}

export function filterJobs<T extends SearchRow>(
  list: T[],
  filters: Filters,
  now = Date.now(),
  score?: (job: Job) => Match,
) {
  const terms = normalizeText(filters.query).split(" ").filter(Boolean);
  const skills = filters.skill.split(",").map(normalizeText).filter(Boolean);
  const candidates = list.filter((row) => {
    const { job, snapshot } = row;
    if (
      (filters.district || filters.municipality) &&
      (!job ||
        (!matchesPortugueseLocation(
          job,
          filters.district,
          filters.municipality,
        ) &&
          !(
            filters.allowUnknownLocation &&
            (!job.district || (job.district === filters.district && !job.city))
          )))
    )
      return false;
    if (
      terms.length &&
      !row.publicTextMatched &&
      !terms.every((term) => searchable(row).title.includes(term))
    )
      return false;
    if (
      skills.length &&
      !skills.every((skill) => searchable(row).skills.has(skill))
    )
      return false;
    if (
      !same(job?.category ?? null, filters.category, filters.categories) ||
      (!(filters.allowUnknownModel && job && !job.workModel) &&
        !same(job?.workModel ?? null, filters.model, filters.models)) ||
      (!(filters.allowUnknownExperience && job && !experience(job)) &&
        !same(
          job
            ? filters.allowUnknownExperience
              ? experience(job)
              : job.experienceLevel
            : null,
          filters.experience,
          filters.experienceLevels,
        )) ||
      !same(
        job?.employmentType ?? null,
        filters.employment,
        filters.employmentTypes,
      ) ||
      !same(job?.contractType ?? null, filters.contract) ||
      !same(job?.sector ?? null, filters.sector)
    )
      return false;
    if (
      (filters.source || filters.sources?.length) &&
      !snapshot.sourceReferences.some((source) =>
        filters.sources?.length
          ? filters.sources.includes(source.sourceId)
          : source.sourceId === filters.source,
      )
    )
      return false;
    if (
      filters.days &&
      (!job?.publishedAt ||
        Date.parse(job.publishedAt) < now - Number(filters.days) * 86_400_000)
    )
      return false;
    if (
      filters.deadline &&
      (!job?.expiresAt ||
        Date.parse(job.expiresAt) <= now ||
        Date.parse(job.expiresAt) > now + Number(filters.deadline) * 86_400_000)
    )
      return false;
    if (filters.salary) {
      const salary = job ? comparableSalary(job) : null;
      if (salary === null || salary < Number(filters.salary)) return false;
    }
    return true;
  });
  const result = (
    score
      ? candidates.map((row) =>
          row.job ? { ...row, match: score(row.job) } : row,
        )
      : candidates
  ).filter(
    ({ match }) =>
      !filters.match ||
      (!match?.excluded &&
        match?.score != null &&
        match.score >= Number(filters.match)),
  );
  return result.sort((a, b) => {
    const locationOrder =
      Number(
        !!a.job &&
          geographicScope(a.job) === "INTERNATIONAL_REMOTE_PT_ELIGIBLE",
      ) -
      Number(
        !!b.job &&
          geographicScope(b.job) === "INTERNATIONAL_REMOTE_PT_ELIGIBLE",
      );
    if (locationOrder) return locationOrder;
    const recent = (
      b.job?.publishedAt ??
      b.job?.firstSeenAt ??
      ""
    ).localeCompare(a.job?.publishedAt ?? a.job?.firstSeenAt ?? "");
    switch (filters.sort) {
      case "company":
        return (
          collator.compare(a.snapshot.companyName, b.snapshot.companyName) ||
          recent
        );
      case "salary":
        return (
          ((b.job && comparableSalary(b.job)) ?? -1) -
            ((a.job && comparableSalary(a.job)) ?? -1) || recent
        );
      case "match":
        return (
          Number(!!a.match?.excluded) - Number(!!b.match?.excluded) ||
          Number(!!a.match?.experienceConflict) -
            Number(!!b.match?.experienceConflict) ||
          (b.match?.excluded ? -1 : (b.match?.score ?? -1)) -
            (a.match?.excluded ? -1 : (a.match?.score ?? -1)) ||
          recent
        );
      default:
        return recent;
    }
  });
}
