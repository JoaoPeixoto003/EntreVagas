import { geographicScope, normalizeText } from "@entrevagas/shared";
import type { Job } from "@entrevagas/shared";
import type { JobEntry } from "../catalog/job-entry";
import type { Match } from "../matching/match";
import type { Application } from "../../storage/schema";
import { applicationClosed } from "../../storage/schema";

export function recommendJobs(
  jobs: Job[],
  score: (job: Job) => Match,
  limit = 4,
) {
  const candidates = jobs
    .flatMap((job) => {
      const match = score(job);
      if (
        match.excluded ||
        match.experienceConflict ||
        (match.roleRequested && !match.titleMatch && !match.skillsMatch) ||
        (match.score === null ? !match.roleMatch : match.score < 50)
      )
        return [];
      return [{ job, match, snapshot: job }];
    })
    .sort(
      (a, b) =>
        Number(geographicScope(b.job) === "PORTUGAL_DOMESTIC") -
          Number(geographicScope(a.job) === "PORTUGAL_DOMESTIC") ||
        Number(b.match.titleMatch) - Number(a.match.titleMatch) ||
        Number(b.match.experienceMatch) - Number(a.match.experienceMatch) ||
        (b.match.score ?? 0) - (a.match.score ?? 0) ||
        b.match.coverage - a.match.coverage ||
        (b.job.publishedAt ?? b.job.firstSeenAt).localeCompare(
          a.job.publishedAt ?? a.job.firstSeenAt,
        ) ||
        a.job.id.localeCompare(b.job.id),
    );
  const recommendations: JobEntry[] = [];
  const deferred = new Set<(typeof candidates)[number]>();
  const companies = new Map<string, (typeof candidates)[number]>();
  for (const [index, candidate] of candidates.entries()) {
    if (geographicScope(candidate.job) !== "PORTUGAL_DOMESTIC") {
      for (const item of deferred) {
        if (geographicScope(item.job) !== "PORTUGAL_DOMESTIC") continue;
        recommendations.push(item);
        deferred.delete(item);
        if (recommendations.length === limit) return recommendations;
      }
    }
    const company = normalizeText(candidate.job.companyName);
    const prior = companies.get(company);
    if (
      prior &&
      geographicScope(prior.job) === geographicScope(candidate.job) &&
      prior.match.titleMatch === candidate.match.titleMatch &&
      (prior.match.score ?? 0) - (candidate.match.score ?? 0) <= 10
    ) {
      const alternative = candidates
        .slice(index + 1, index + 13)
        .some(
          (item) =>
            !companies.has(normalizeText(item.job.companyName)) &&
            geographicScope(item.job) === geographicScope(candidate.job) &&
            item.match.titleMatch === candidate.match.titleMatch &&
            (item.match.score ?? 0) >= (candidate.match.score ?? 0) - 7,
        );
      if (alternative) {
        deferred.add(candidate);
        continue;
      }
    }
    companies.set(company, candidate);
    recommendations.push(candidate);
    if (recommendations.length === limit) break;
  }
  return [...recommendations, ...deferred].slice(0, limit);
}

export function newlyDiscovered(
  jobs: Job[],
  previousVisit: string | null,
  now: string,
) {
  if (!previousVisit) return [];
  return jobs
    .filter(
      (job) =>
        job.status === "ACTIVE" &&
        (!job.expiresAt || job.expiresAt > now) &&
        !job.temporaryUntil &&
        job.firstSeenAt > previousVisit &&
        job.firstSeenAt <= now,
    )
    .sort(
      (a, b) =>
        b.firstSeenAt.localeCompare(a.firstSeenAt) || a.id.localeCompare(b.id),
    );
}

export function nextActions(applications: Application[], now: string) {
  return applications
    .filter((application) => !applicationClosed(application))
    .flatMap((application) => {
      const actions = (application.interviews ?? [])
        .filter((item) => item.status === "SCHEDULED")
        .map((item) => ({
          id: item.id,
          at: item.at,
          title: item.title || item.type,
          application,
        }));
      if (application.interviewAt && application.interviewAt >= now)
        actions.push({
          id: application.jobId + "-interview",
          at: application.interviewAt,
          title: "Entrevista",
          application,
        });
      if (application.followUp && !application.followUp.completed)
        actions.push({
          id: application.jobId + "-follow-up",
          at: application.followUp.at,
          title: application.followUp.title,
          application,
        });
      return actions;
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}
