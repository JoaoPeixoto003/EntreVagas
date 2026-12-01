import { useState } from "react";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChevronRight,
  Plus,
} from "lucide-react";
import { useLocation } from "react-router";
import { PageHeading, Empty, formatDate } from "../../components/ui/page";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { useWorkspace } from "../../storage/context";
import { applicationStatuses, applicationClosed } from "../../storage/schema";
import { ApplicationForm } from "./application-form";
import {
  applicationFilters,
  filterApplications,
  sortApplications,
} from "./application-list";
import { isTemporaryReference } from "../../storage/job-reference";
import { nextInterview } from "../../storage/application-history";
import { CsvExport } from "./csv-export";
import { ManualOpportunityDialog, manualLabel } from "./manual-opportunity";

export function Applications() {
  const { applications, manualJobs } = useWorkspace();
  const location = useLocation();
  const target = location.state as { jobId?: string; filter?: string } | null;
  const [filter, setFilter] = useState(target?.filter === "open" ? "open" : "");
  const [sort, setSort] = useState("updated");
  const [editing, setEditing] = useState<
    { jobId: string; trigger?: HTMLElement } | undefined
  >(target?.jobId ? { jobId: target.jobId } : undefined);
  const [manual, setManual] = useState<{ id?: string; trigger: HTMLElement }>();
  const list = sortApplications(filterApplications(applications, filter), sort);
  const active = applications.find(
    (application) => application.jobId === editing?.jobId,
  );
  const selected = manualJobs.find(
    (opportunity) => opportunity.id === manual?.id,
  );
  const now = new Date().toISOString();
  const manualApplication =
    active && manualJobs.find(({ id }) => id === active.jobId);
  const opportunityFacts =
    active &&
    [
      [
        "Área profissional",
        manualApplication?.category ?? active.details?.category,
      ],
      [
        "Localização",
        manualApplication
          ? manualApplication.location ||
            [manualApplication.municipality, manualApplication.district]
              .filter(Boolean)
              .join(", ")
          : active.details?.locationLabel,
      ],
      ["Regime", manualApplication?.workModel ?? active.details?.workModel],
      [
        "Vínculo",
        manualApplication?.contractType || active.details?.contractType,
      ],
    ].filter(([, value]) => value);
  return (
    <>
      <PageHeading
        title="Candidaturas"
        intro="Acompanha o progresso de cada candidatura."
        action={
          <div className="detail-actions">
            <Button
              variant="outline"
              onClick={(event) => setManual({ trigger: event.currentTarget })}
            >
              <Plus size={17} /> Adicionar oportunidade
            </Button>
            <CsvExport current={list} />
          </div>
        }
      />
      <div className="collection-toolbar">
        <h2>
          {list.length === 1 ? "1 candidatura" : `${list.length} candidaturas`}
        </h2>
        <div className="collection-selects">
          <label className="sort-control">
            Estado
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              {applicationFilters.map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
              {Object.entries(applicationStatuses)
                .filter(([value]) => value !== "OFFER" && value !== "REJECTED")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label className="sort-control">
            Ordenar{" "}
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="updated">Última atualização</option>
              <option value="created">Data da candidatura</option>
              <option value="interview">Próxima entrevista</option>
              <option value="followup">Próximo passo</option>
              <option value="company">Empresa</option>
            </select>
          </label>
        </div>
      </div>
      {list.length ? (
        <ul className="application-list">
          {list.map((application) => {
            const upcoming = nextInterview(application, now);
            return (
              <li key={application.jobId}>
                <span className="icon-tile">
                  <BriefcaseBusiness size={19} />
                </span>
                <div className="application-main">
                  <h3>
                    <button
                      onClick={(event) =>
                        setEditing({
                          jobId: application.jobId,
                          trigger: event.currentTarget,
                        })
                      }
                    >
                      {application.snapshot.title}
                    </button>
                  </h3>
                  <p>
                    {application.snapshot.companyName}
                    {application.jobId.startsWith("manual-") &&
                      " · " + manualLabel}
                  </p>
                  {upcoming && (
                    <p className="interview-line">
                      <CalendarDays size={15} />
                      {formatDate(upcoming, true)}
                    </p>
                  )}
                </div>
                <span
                  className={`status-label ${applicationClosed(application) ? "status-neutral" : "status-information"}`}
                >
                  {application.archived
                    ? "Arquivada"
                    : applicationStatuses[application.status]}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="job-open-icon"
                  aria-label={`Editar candidatura a ${application.snapshot.title}`}
                  onClick={(event) =>
                    setEditing({
                      jobId: application.jobId,
                      trigger: event.currentTarget,
                    })
                  }
                >
                  <ChevronRight size={19} />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          icon={BriefcaseBusiness}
          title={
            applications.length
              ? "Sem candidaturas neste estado"
              : "Ainda não há candidaturas"
          }
        >
          {applications.length
            ? "Escolhe outro estado para ver mais candidaturas."
            : "Abre uma vaga e seleciona «Registar candidatura» para começar a acompanhá-la."}
        </Empty>
      )}
      {!!manualJobs.length && (
        <section className="work-section">
          <div className="section-heading">
            <h2>Oportunidades manuais</h2>
          </div>
          <ul className="compact-list manual-opportunities">
            {[...manualJobs]
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .map((item) => (
                <li key={item.id}>
                  <div>
                    <Button
                      variant="ghost"
                      size="small"
                      onClick={(event) =>
                        setManual({ id: item.id, trigger: event.currentTarget })
                      }
                    >
                      {item.title}
                    </Button>
                    <p>
                      {item.companyName} · {manualLabel}
                    </p>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      )}
      {manual && (!manual.id || selected) && (
        <ManualOpportunityDialog
          item={selected}
          trigger={manual.trigger}
          onClose={() => setManual(undefined)}
        />
      )}
      {active && editing && (
        <Dialog
          title={active.snapshot.title}
          description={
            active.snapshot.companyName +
            (manualApplication ? " · " + manualLabel : "")
          }
          onClose={() => setEditing(undefined)}
          trigger={editing.trigger}
        >
          {active.snapshot.sourceUrl &&
            !isTemporaryReference(active.snapshot) && (
              <a
                className="text-link"
                href={active.snapshot.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Consultar anúncio original
              </a>
            )}
          {!!opportunityFacts?.length && (
            <dl className="summary-details details-grid">
              {opportunityFacts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <ApplicationForm
            key={active.jobId}
            application={active}
            job={active.snapshot}
            onDone={() => setEditing(undefined)}
            onCancel={() => setEditing(undefined)}
          />
        </Dialog>
      )}
    </>
  );
}
