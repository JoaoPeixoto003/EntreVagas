import { useEffect, useState } from "react";
import { ExternalLink, Heart, Info } from "lucide-react";
import {
  eligibility,
  geographicScope,
  internationalRemoteLabel,
} from "@entrevagas/shared";
import type { Job } from "@entrevagas/shared";
import { Dialog } from "../../components/ui/dialog";
import { Button } from "../../components/ui/button";
import { formatDate } from "../../components/ui/page";
import { useWorkspace } from "../../storage/context";
import { jobStatuses } from "../../storage/schema";
import type { JobStatus } from "../../storage/schema";
import { ApplicationForm } from "../applications/application-form";
import { matchJob } from "../matching/match";
import { useCatalog } from "./context";
import type { Selection } from "./job-list";
import { useJobActions } from "./use-job-actions";
import { CatalogHttpError, getJobDetails } from "../../services/catalog";
import { useRemovedJobs } from "../../storage/context";
import {
  isTemporaryReference,
  redactedJobReference,
} from "../../storage/job-reference";

function detailsSalary(job: Job) {
  if (
    !job.salaryCurrency ||
    !job.salaryPeriod ||
    (job.salaryMin === null && job.salaryMax === null)
  )
    return null;
  const format = (amount: number) =>
    new Intl.NumberFormat("pt-PT", {
      style: "currency",
      currency: job.salaryCurrency ?? "EUR",
      maximumFractionDigits: 0,
    }).format(amount);
  const salary =
    job.salaryMin !== null &&
    job.salaryMax !== null &&
    job.salaryMin !== job.salaryMax
      ? `${format(job.salaryMin)} – ${format(job.salaryMax)}`
      : format(job.salaryMin ?? job.salaryMax ?? 0);
  return `${salary} / ${job.salaryPeriod}`;
}

export function JobDetails({
  selection,
  onClose,
}: {
  selection: Selection;
  onClose: () => void;
}) {
  const { trigger } = selection;
  const removed = useRemovedJobs().has(selection.snapshot.id);
  const snapshot = removed
    ? redactedJobReference(selection.snapshot.id)
    : selection.snapshot;
  const catalog = useCatalog();
  const summary = removed ? undefined : catalog.byId.get(snapshot.id);
  const [detail, setDetail] = useState<Job>();
  const [detailStatus, setDetailStatus] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const temporary = isTemporaryReference(snapshot);
  const fetchDetail =
    !removed && !temporary && (!summary || summary.detailAvailable === true);
  useEffect(() => {
    if (!fetchDetail) return;
    const controller = new AbortController();
    setDetailStatus(null);
    void getJobDetails(snapshot.id, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setDetail(value);
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setDetailStatus(
            error instanceof CatalogHttpError ? error.status : 503,
          );
      },
    );
    return () => controller.abort();
  }, [snapshot.id, fetchDetail, attempt]);
  const job = removed ? undefined : (detail ?? summary);
  const display = job ?? snapshot;
  const applicationUrl = job?.applicationUrl ?? snapshot.sourceUrl;
  const international =
    job && geographicScope(job) === "INTERNATIONAL_REMOTE_PT_ELIGIBLE";
  const { profile, preferences } = useWorkspace();
  const actions = useJobActions(snapshot);
  const [register, setRegister] = useState(false);
  const match =
    job && profile
      ? matchJob(
          job,
          profile,
          international
            ? { ...preferences, internationalRemote: true }
            : preferences,
        )
      : undefined;

  const facts = job
    ? [
        [
          "Local de trabalho",
          international ? internationalRemoteLabel : job.locationLabel,
        ],
        ["Modelo", international ? null : job.workModel],
        [
          "Prazo de candidatura",
          job.expiresAt ? formatDate(job.expiresAt) : null,
        ],
        ["Salário", job.salaryText || detailsSalary(job)],
        ["Contrato", job.contractType],
        ["Vínculo", job.employmentType],
        ["Experiência", job.experienceLevel],
        ["Área", job.category],
        ["Setor", job.sector],
        ["Regras da fonte", international ? job.geography?.restrictions : null],
        [
          "Elegibilidade",
          !international && job.country !== "PT"
            ? eligibility[job.geographicEligibility]
            : null,
        ],
        ["País da sede", job.geography?.employerCountry],
        ["Publicada", job.publishedAt ? formatDate(job.publishedAt) : null],
      ].filter(([, value]) => value?.trim())
    : [];
  return (
    <Dialog
      side
      title={
        register
          ? actions.application
            ? "Editar candidatura"
            : "Registar candidatura"
          : display.title
      }
      description={
        register
          ? `${display.title} · ${display.companyName}`
          : display.companyName
      }
      onClose={onClose}
      trigger={trigger}
    >
      {register ? (
        <ApplicationForm
          job={snapshot}
          details={job && { ...job, contractType: job.contractType ?? null }}
          application={actions.application}
          onCancel={() => setRegister(false)}
          onDone={() => setRegister(false)}
        />
      ) : (
        <div className="details-stack">
          {!job && (
            <p className="inline-info">
              <Info size={19} />
              {removed
                ? "O anúncio foi retirado. As tuas notas e o histórico continuam guardados."
                : temporary
                  ? "A vaga temporária já não está disponível. O teu acompanhamento continua guardado."
                  : detailStatus === 410 || catalog.closedIds.has(snapshot.id)
                    ? "Esta vaga expirou. Podes continuar a consultar a referência que guardaste."
                    : detailStatus === 404
                      ? "Vaga indisponível. A referência guardada continua disponível."
                      : "Vaga fora dos resultados disponíveis. A referência guardada mantém-se."}
            </p>
          )}
          {detailStatus !== null &&
            detailStatus !== 404 &&
            detailStatus !== 410 && (
              <p className="collection-caption" role="status">
                O resumo do anúncio está indisponível.{" "}
                <Button
                  variant="ghost"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Tentar novamente
                </Button>
              </p>
            )}
          <div className="detail-actions">
            {(!temporary || job) && applicationUrl && (
              <Button asChild>
                <a
                  href={applicationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Consultar anúncio original <ExternalLink size={16} />
                </a>
              </Button>
            )}
            {profile && (
              <Button
                variant="outline"
                aria-pressed={actions.favorite}
                onClick={actions.toggle}
              >
                <Heart
                  size={17}
                  fill={actions.favorite ? "currentColor" : "none"}
                />
                {actions.favorite ? "Guardada" : "Guardar"}
              </Button>
            )}
          </div>
          {job && (
            <>
              {facts.length > 0 && (
                <dl className="summary-details details-grid">
                  {facts.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {job.descriptionExcerpt && (
                <section className="detail-section">
                  <h3>Sobre a vaga</h3>
                  <p>{job.descriptionExcerpt}</p>
                </section>
              )}
              {job.skills.length > 0 && (
                <section>
                  <h3>Competências</h3>
                  <div className="job-skills">
                    {job.skills.map((skill) => (
                      <span key={skill}>{skill}</span>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
          {match && (match.excluded || match.evidence.length > 0) && (
            <section className="detail-section">
              <h3>
                {match.excluded
                  ? "Excluída pelo teu perfil"
                  : match.score === null
                    ? "Afinidade por estimar"
                    : `${match.score}% de afinidade estimada`}
              </h3>
              {match.excluded ? (
                <p>
                  {match.geographyExcluded
                    ? match.excluded
                    : `O anúncio contém o termo «${match.excluded}».`}
                </p>
              ) : (
                <>
                  {match.selectedSkills > 0 && (
                    <p>
                      Na lista da vaga · {match.listedSkills.length} de{" "}
                      {match.selectedSkills} competências do teu perfil
                    </p>
                  )}
                  <details className="affinity-details">
                    <summary>Como foi calculada</summary>
                    <p>
                      Informação disponível para {match.coverage}% dos
                      critérios.
                    </p>
                    {match.mentionedSkills.length > 0 && (
                      <p>
                        Mencionadas no texto ·{" "}
                        {match.mentionedSkills.join(", ")}.
                      </p>
                    )}
                    <ul className="evidence">
                      {match.evidence.map((item) => (
                        <li key={item.explanation}>{item.explanation}</li>
                      ))}
                    </ul>
                  </details>
                </>
              )}
            </section>
          )}
          {display.sourceReferences.length > 0 && (
            <section className="detail-section">
              <h3>Fonte do anúncio</h3>
              <ul className="text-links">
                {display.sourceReferences.map((source) => (
                  <li key={`${source.sourceId}:${source.externalId}`}>
                    <a
                      href={source.url}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {source.sourceName} <ExternalLink size={14} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {profile && (
            <section className="detail-section application-tracking">
              <h3>Acompanhamento</h3>
              <div className="detail-actions">
                <Button variant="outline" onClick={() => setRegister(true)}>
                  {actions.application
                    ? "Editar candidatura"
                    : "Registar candidatura"}
                </Button>
                {!actions.application && (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      actions.setStatus(
                        actions.status === "DISCARDED"
                          ? "TO_REVIEW"
                          : "DISCARDED",
                      )
                    }
                  >
                    {actions.status === "DISCARDED"
                      ? "Recuperar vaga"
                      : "Descartar"}
                  </Button>
                )}
              </div>
              <label className="field">
                <span>Estado da vaga</span>
                <select
                  value={actions.status}
                  disabled={!!actions.application}
                  onChange={(event) =>
                    actions.setStatus(event.target.value as JobStatus)
                  }
                >
                  {Object.entries(jobStatuses).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}
