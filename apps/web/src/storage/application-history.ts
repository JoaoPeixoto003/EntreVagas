import { applicationStatuses, closedStatus } from "./schema";
import type {
  Application,
  ApplicationEvent,
  ApplicationFields,
} from "./schema";

type EventData = Omit<ApplicationEvent, "id" | "at" | "jobId">;

export function nextInterview(application: Application, after = "") {
  const planned = (application.interviews ?? [])
    .filter((interview) => interview.status === "SCHEDULED")
    .map((interview) => interview.at);
  if (application.interviewAt) planned.push(application.interviewAt);
  return planned.filter((at) => at >= after).sort()[0] ?? null;
}

export function applicationChanges(
  previous: Application | undefined,
  values: ApplicationFields,
): EventData[] {
  const events: EventData[] = [];
  if (!previous)
    events.push({ type: "APPLICATION_CREATED", status: values.status });
  else if (previous.status !== values.status) {
    events.push({
      type: "STATUS_CHANGED",
      previousStatus: previous.status,
      status: values.status,
    });
  }
  if (
    previous &&
    ((closedStatus(previous.status) && !closedStatus(values.status)) ||
      (previous.archived && !values.archived))
  ) {
    events.push({ type: "APPLICATION_REOPENED" });
  }
  if (values.archived && !previous?.archived)
    events.push({ type: "APPLICATION_ARCHIVED" });
  if ((previous?.note ?? "") !== values.note)
    events.push({ type: previous?.note ? "NOTE_UPDATED" : "NOTE_ADDED" });
  for (const interview of values.interviews ?? []) {
    const prior = previous?.interviews?.find(({ id }) => id === interview.id);
    if (prior && JSON.stringify(prior) === JSON.stringify(interview)) continue;
    const type =
      interview.status !== prior?.status && interview.status === "CANCELLED"
        ? "INTERVIEW_CANCELLED"
        : interview.status !== prior?.status && interview.status === "COMPLETED"
          ? "INTERVIEW_COMPLETED"
          : prior
            ? "INTERVIEW_UPDATED"
            : "INTERVIEW_SCHEDULED";
    events.push({ type, interviewId: interview.id, scheduledAt: interview.at });
  }
  if (values.interviewAt !== (previous?.interviewAt ?? null)) {
    events.push({
      type: !values.interviewAt
        ? "INTERVIEW_CANCELLED"
        : previous?.interviewAt
          ? "INTERVIEW_UPDATED"
          : "INTERVIEW_SCHEDULED",
      scheduledAt: values.interviewAt ?? undefined,
    });
  }
  if (
    values.followUp &&
    JSON.stringify(values.followUp) !== JSON.stringify(previous?.followUp)
  ) {
    events.push({
      type: values.followUp.completed
        ? "FOLLOW_UP_COMPLETED"
        : "FOLLOW_UP_SCHEDULED",
      scheduledAt: values.followUp.at,
    });
  }
  return events;
}

export function historyLabel(event: ApplicationEvent) {
  const status = event.status ? applicationStatuses[event.status] : "";
  switch (event.type) {
    case "APPLICATION_CREATED":
      return "Candidatura registada · " + status;
    case "STATUS_CHANGED":
      return (
        "Estado alterado de " +
        applicationStatuses[event.previousStatus!] +
        " para " +
        status +
        "."
      );
    case "NOTE_ADDED":
      return "Nota pessoal adicionada.";
    case "NOTE_UPDATED":
      return "Nota pessoal atualizada.";
    case "INTERVIEW_SCHEDULED":
      return "Entrevista agendada.";
    case "INTERVIEW_UPDATED":
      return "Entrevista atualizada.";
    case "INTERVIEW_COMPLETED":
      return "Entrevista concluída.";
    case "INTERVIEW_CANCELLED":
      return "Entrevista cancelada.";
    case "FOLLOW_UP_SCHEDULED":
      return "Próximo passo agendado.";
    case "FOLLOW_UP_COMPLETED":
      return "Próximo passo concluído.";
    case "APPLICATION_REOPENED":
      return "Candidatura reaberta.";
    case "APPLICATION_ARCHIVED":
      return "Candidatura arquivada.";
    default:
      return status;
  }
}
