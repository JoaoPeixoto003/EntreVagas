import { useState } from "react";
import type { WorkspaceSnapshot } from "../../storage/opportunity";
import { Button } from "../../components/ui/button";
import { formatDate } from "../../components/ui/page";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import { applicationStatuses } from "../../storage/schema";
import type {
  Application,
  ApplicationDetails,
  ApplicationStatus,
  Interview,
} from "../../storage/schema";
import { removeApplication, saveApplication } from "../../storage/workspace";
import { Field } from "../workspace/profile-fields";
import { historyLabel } from "../../storage/application-history";
import { InterviewFields, toDateInput, toInstant } from "./interview-fields";

const statusEntries = Object.entries(applicationStatuses) as [
  ApplicationStatus,
  string,
][];

export function ApplicationForm({
  job,
  application,
  details,
  onDone,
  onCancel,
}: {
  job: WorkspaceSnapshot;
  application?: Application;
  details?: ApplicationDetails;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { applicationEvents } = useWorkspace();
  const { run, notify } = useWorkspaceActions();
  const [status, setStatus] = useState<ApplicationStatus>(
    application?.status ?? "APPLIED",
  );
  const [note, setNote] = useState(application?.note ?? "");
  const [interview, setInterview] = useState(
    toDateInput(application?.interviewAt),
  );
  const [interviews, setInterviews] = useState<Interview[]>(
    application?.interviews ?? [],
  );
  const [followTitle, setFollowTitle] = useState(
    application?.followUp?.title ?? "",
  );
  const [followDate, setFollowDate] = useState(
    toDateInput(application?.followUp?.at),
  );
  const [followDone, setFollowDone] = useState(
    application?.followUp?.completed ?? false,
  );
  const [archived, setArchived] = useState(application?.archived ?? false);
  const [error, setError] = useState("");
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [busy, setBusy] = useState(false);
  const history = applicationEvents
    .filter((event) => event.jobId === job.id)
    .sort((a, b) => b.at.localeCompare(a.at));

  if (confirmRemoval)
    return (
      <div className="form-stack">
        <h3>Remover esta candidatura?</h3>
        <p>
          O histórico, as notas e a data de entrevista desta candidatura serão
          eliminados.
        </p>
        <div className="form-actions">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setConfirmRemoval(false)}
          >
            Voltar
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void run(
                () => removeApplication(job.id),
                () => {
                  notify({ text: "Candidatura removida." });
                  onDone();
                },
              ).finally(() => setBusy(false));
            }}
          >
            Confirmar remoção
          </Button>
        </div>
      </div>
    );

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        let updatedInterviews: Interview[];
        let interviewAt: string | null;
        let followUp: Application["followUp"];
        try {
          const now = new Date().toISOString();
          updatedInterviews = interviews.map((item) => {
            const at = item.at.endsWith("Z") ? item.at : toInstant(item.at);
            const next = { ...item, at };
            const old = application?.interviews?.find(
              ({ id }) => id === item.id,
            );
            return JSON.stringify(old) === JSON.stringify(next)
              ? next
              : { ...next, updatedAt: now };
          });
          interviewAt = interview
            ? interview === toDateInput(application?.interviewAt)
              ? application!.interviewAt
              : toInstant(interview)
            : null;
          if (!!followTitle.trim() !== !!followDate)
            throw new Error("Indica o próximo passo e a respetiva data.");
          followUp = followDate
            ? {
                title: followTitle.trim(),
                at: toInstant(followDate),
                completed: followDone,
              }
            : null;
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Verifica as datas introduzidas.",
          );
          return;
        }
        setBusy(true);
        void run(
          () =>
            saveApplication(
              job,
              {
                status,
                note,
                interviewAt,
                interviews: updatedInterviews,
                followUp,
                archived,
              },
              !application,
              undefined,
              details,
              application?.updatedAt,
            ),
          (changed) => {
            notify({
              text: changed
                ? application
                  ? "Candidatura atualizada."
                  : "Candidatura registada."
                : "A candidatura já foi alterada noutra janela.",
              error: !changed,
            });
            onDone();
          },
        ).finally(() => setBusy(false));
      }}
    >
      <div className="form-grid">
        <Field label="Estado">
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as ApplicationStatus)
            }
          >
            {statusEntries.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {application?.interviewAt && (
          <Field label="Data da entrevista anterior">
            <input
              type="datetime-local"
              value={interview}
              onChange={(event) => setInterview(event.target.value)}
            />
          </Field>
        )}
      </div>
      <Field label="Nota pessoal">
        <textarea
          rows={5}
          maxLength={10_000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <InterviewFields items={interviews} set={setInterviews} />
      <section className="work-section follow-up-fields">
        <h3>Próximo passo</h3>
        <div className="form-grid">
          <Field label="Ação a realizar">
            <input
              value={followTitle}
              maxLength={120}
              onChange={(event) => setFollowTitle(event.target.value)}
              placeholder="Ex. Contactar recrutador"
            />
          </Field>
          <Field label="Data e hora do próximo passo">
            <input
              type="datetime-local"
              value={followDate}
              onChange={(event) => setFollowDate(event.target.value)}
            />
          </Field>
        </div>
        {!!followTitle && (
          <label className="scope-check">
            <input
              type="checkbox"
              checked={followDone}
              onChange={(event) => setFollowDone(event.target.checked)}
            />
            Próximo passo concluído
          </label>
        )}
      </section>
      {application && (
        <label className="scope-check">
          <input
            type="checkbox"
            checked={archived}
            onChange={(event) => setArchived(event.target.checked)}
          />
          Arquivar candidatura
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {history.length > 0 && (
        <section className="history" aria-label="Histórico da candidatura">
          <h3>Histórico</h3>
          <ol>
            {history.map((event) => (
              <li key={event.id}>
                <span>
                  {historyLabel(event)}
                  {event.scheduledAt && (
                    <small>{formatDate(event.scheduledAt, true)}</small>
                  )}
                </span>
                <time dateTime={event.at}>{formatDate(event.at, true)}</time>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="form-actions multi-actions">
        {application && (
          <Button
            variant="danger"
            className="left-action"
            disabled={busy}
            onClick={() => setConfirmRemoval(true)}
          >
            Remover candidatura
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {application ? "Guardar alterações" : "Registar candidatura"}
        </Button>
      </div>
    </form>
  );
}
