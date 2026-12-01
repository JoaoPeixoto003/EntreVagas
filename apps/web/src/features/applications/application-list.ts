import { nextInterview } from "../../storage/application-history";
import { applicationClosed } from "../../storage/schema";
import type { Application } from "../../storage/schema";

export const applicationFilters = [
  ["", "Todas"],
  ["open", "Em curso"],
  ["interviews", "Entrevistas"],
  ["OFFER", "Propostas"],
  ["closed", "Concluídas"],
  ["REJECTED", "Rejeitadas"],
] as const;

export function filterApplications(
  applications: Application[],
  filter: string,
) {
  const now = new Date().toISOString();
  return applications.filter((application) => {
    switch (filter) {
      case "":
        return true;
      case "open":
        return !applicationClosed(application);
      case "closed":
        return applicationClosed(application);
      case "interviews":
        return (
          !applicationClosed(application) &&
          (application.status === "INTERVIEW" ||
            application.status === "TECHNICAL_TEST" ||
            !!nextInterview(application, now))
        );
      default:
        return application.status === filter;
    }
  });
}

export function sortApplications(applications: Application[], sort: string) {
  const now = new Date().toISOString();
  const followUpAt = (application: Application) =>
    application.followUp?.completed ? null : application.followUp?.at;
  return [...applications].sort((a, b) => {
    switch (sort) {
      case "created":
        return b.createdAt.localeCompare(a.createdAt);
      case "interview":
        return (nextInterview(a, now) ?? "~").localeCompare(
          nextInterview(b, now) ?? "~",
        );
      case "followup":
        return (followUpAt(a) ?? "~").localeCompare(followUpAt(b) ?? "~");
      case "company":
        return a.snapshot.companyName.localeCompare(
          b.snapshot.companyName,
          "pt-PT",
        );
      default:
        return b.updatedAt.localeCompare(a.updatedAt);
    }
  });
}
