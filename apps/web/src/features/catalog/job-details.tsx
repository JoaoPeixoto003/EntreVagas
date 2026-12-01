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
import { getJobDetails } from "../../services/catalog";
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
    return "Por indicar";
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
  const [detailFailed, setDetailFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const fetchDetail = summary?.detailAvailable === true;
  useEffect(() => {
    if (!fetchDetail) return;
    const controller = new AbortController();
    setDetailFailed(false);
    void getJobDetails(snapshot.id, controller.signal).then(setDetail, () => {
      if (!controller.signal.aborted) setDetailFailed(true);
    });
    return () => controller.abort();
  }, [snapshot.id, fetchDetail, attempt]);
  const job = summary ? (detail ?? summary) : undefined;
  const display = job ?? snapshot;
  const applicationUrl = job?.applicationUrl ?? snapshot.sourceUrl;
  const international =
    job && geographicScope(job) === "INTERNATIONAL_REMOTE_PT_ELIGIBLE";
  const temporary = isTemporaryReference(snapshot);
  const { profile, preferences } = useWorkspace();
  const actions = useJobActions(snapshot);
  const [register, setRegister] = useState(false);
  const match = job
    ? matchJob(
        job,
        profile,
        international
          ? { ...preferences, internationalRemote: true }
          : preferences,
      )
    : undefined;
  const complete =
    catalog.loaded && !catalog.more && !catalog.failed && !catalog.busy;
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
                  ? "A cache do Bons Empregos expirou ou a vaga deixou de estar disponível. O teu acompanhamento continua guardado."
                  : catalog.closedIds.has(snapshot.id)
                    ? "Esta vaga expirou. Podes continuar a consultar a referência que guardaste."
                    : complete
                      ? "Esta vaga já não consta do catálogo ativo. A referência que guardaste continua disponível."
                      : "Esta vaga não consta da parte carregada do catálogo. A referência que guardaste continua disponível."}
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
          </div>
          {applicationUrl && (!temporary || job) && (
            <p className="collection-caption">
              A candidatura é feita no site do anúncio. Regista-a aqui para
              acompanhar o progresso.
            </p>
          )}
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
                    actions.status === "DISCARDED" ? "TO_REVIEW" : "DISCARDED",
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
          {job && (
            <>
              <dl className="summary-details details-grid">
                {[
                  [
                    "Local de trabalho",
                    international
                      ? internationalRemoteLabel
                      : job.locationLabel,
                  ],
                  ...(international && job.geography?.restrictions
                    ? [["Regras da fonte", job.geography.restrictions]]
                    : []),
                  ["País da sede", job.geography?.employerCountry],
                  ...(!international && job.country !== "PT"
                    ? [
                        [
                          "Elegibilidade",
                          eligibility[job.geographicEligibility],
                        ],
                      ]
                    : []),
                  ["Área", job.category],
                  ["Setor", job.sector],
                  ["Modelo", job.workModel],
                  ["Experiência", job.experienceLevel],
                  ["Vínculo", job.employmentType],
                  ["Contrato", job.contractType],
                  ["Salário", job.salaryText ?? detailsSalary(job)],
                  [
                    "Prazo de candidatura",
                    job.expiresAt ? formatDate(job.expiresAt) : null,
                  ],
                  [
                    "Publicada",
                    job.publishedAt ? formatDate(job.publishedAt) : null,
                  ],
                  ["Verificada", formatDate(job.lastVerifiedAt)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value ?? "Por indicar"}</dd>
                  </div>
                ))}
              </dl>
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
              {detailFailed && (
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
              {job.descriptionExcerpt && (
                <section className="detail-section">
                  <h3>Sobre a vaga</h3>
                  <p>{job.descriptionExcerpt}</p>
                </section>
              )}
            </>
          )}
          {match && (
            <section className="detail-section">
              <h3>
                {match.excluded
                  ? "Excluída pelo teu perfil"
                  : match.score === null
                    ? "Informação insuficiente para calcular afinidade"
                    : `${match.score}% de afinidade`}
              </h3>
              {match.excluded ? (
                <p>
                  {match.geographyExcluded
                    ? match.excluded
                    : `O anúncio contém o termo «${match.excluded}».`}
                </p>
              ) : (
                <p>
                  Cobertura da informação: {match.coverage}%. A afinidade estima
                  a relevância para as tuas preferências.
                </p>
              )}
              {match.evidence.length > 0 && (
                <ul className="evidence">
                  {match.evidence.map((item) => (
                    <li key={item.explanation}>{item.explanation}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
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
        </div>
      )}
    </Dialog>
  );
}
