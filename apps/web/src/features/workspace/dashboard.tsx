import { useEffect, useMemo, useState } from "react";
import { BriefcaseBusiness, Compass } from "lucide-react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import {
  Empty,
  formatCount,
  formatDate,
  PageHeading,
} from "../../components/ui/page";
import { useWorkspace } from "../../storage/context";
import { applicationStatuses, applicationClosed } from "../../storage/schema";
import { completeVisit, markVisit } from "../../storage/workspace";
import { CatalogFeedback, PartialCatalog } from "../catalog/catalog-feedback";
import { profileCatalog } from "../catalog/profile-discovery";
import { createMatcher } from "../matching/match";
import { newlyDiscovered, nextActions } from "./recommendations";
import { useRecommendations } from "./use-recommendations";
import { useCatalog } from "../catalog/context";
import { JobDetails } from "../catalog/job-details";
import { JobList } from "../catalog/job-list";
import type { Selection } from "../catalog/job-list";

export function Dashboard() {
  const catalog = useCatalog();
  const workspace = useWorkspace();
  const [selection, setSelection] = useState<Selection>();
  const [now] = useState(() => new Date().toISOString());
  const [lastVisit, setLastVisit] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void markVisit().then(
      (value) => {
        if (active) setLastVisit(value);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  const partial =
    catalog.busy ||
    catalog.more ||
    catalog.failed ||
    catalog.temporaryFailed ||
    catalog.temporaryPending;
  useEffect(() => {
    if (!catalog.loaded || catalog.busy || catalog.failed) return;
    void completeVisit().catch(() => undefined);
  }, [catalog.busy, catalog.failed, catalog.loaded]);

  const states = useMemo(
    () =>
      new Set(
        workspace.jobStates
          .filter(({ status }) => status !== "TO_REVIEW")
          .map((item) => item.jobId),
      ),
    [workspace.jobStates],
  );
  const applied = useMemo(
    () => new Set(workspace.applications.map((item) => item.jobId)),
    [workspace.applications],
  );
  const matcher = useMemo(
    () => createMatcher(workspace.profile, workspace.preferences),
    [workspace.profile, workspace.preferences],
  );
  const active = useMemo(
    () =>
      catalog.jobs.filter(
        (job) =>
          job.status === "ACTIVE" && (!job.expiresAt || job.expiresAt > now),
      ),
    [catalog.jobs, now],
  );
  const relevant = useMemo(
    () => profileCatalog(active, workspace.profile, workspace.preferences),
    [active, workspace.profile, workspace.preferences],
  );
  const eligible = useMemo(
    () => relevant.filter((job) => !states.has(job.id) && !applied.has(job.id)),
    [relevant, states, applied],
  );
  const recommendations = useRecommendations(eligible, matcher, catalog.busy);
  const recentJobs = useMemo(
    () => newlyDiscovered(eligible, lastVisit, now),
    [eligible, lastVisit, now],
  );
  const applications = useMemo(
    () =>
      [...workspace.applications].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    [workspace.applications],
  );
  const actions = useMemo(
    () => nextActions(applications, now),
    [applications, now],
  );
  const indicators = [
    {
      label: "Por analisar",
      count: catalog.loaded ? eligible.length : null,
      partial: catalog.loaded && partial,
      to: "/explorar",
      state: { status: "TO_REVIEW", mode: "profile" },
    },
    {
      label: "Candidaturas ativas",
      count: workspace.applications.filter(
        (application) => !applicationClosed(application),
      ).length,
      to: "/candidaturas",
      state: { filter: "open" },
    },
    {
      label: "Favoritos",
      count: workspace.favorites.length,
      to: "/favoritos",
    },
    {
      label: "Descartadas",
      count: workspace.jobStates.filter((item) => item.status === "DISCARDED")
        .length,
      to: "/explorar",
      state: { status: "DISCARDED", mode: "all" },
    },
  ];
  return (
    <>
      <PageHeading
        title="O teu próximo passo."
        action={
          <Button asChild>
            <Link to="/explorar">
              <Compass size={18} />
              Explorar vagas
            </Link>
          </Button>
        }
      />
      <nav className="status-strip" aria-label="Resumo do teu espaço">
        {indicators.map(({ to, state, label, count, partial }) => (
          <div className="status-item" key={label}>
            <Link to={to} state={state}>
              <span>
                <strong>{count === null ? "—" : formatCount(count)}</strong>
                <span>
                  {label}
                  {partial && (
                    <span className="sr-only"> · Contagem parcial</span>
                  )}
                </span>
              </span>
            </Link>
            {partial && <PartialCatalog />}
          </div>
        ))}
      </nav>
      {!!actions.length && (
        <section className="work-section">
          <div className="section-heading">
            <h2>Próximos passos</h2>
          </div>
          <ul className="compact-list">
            {actions.slice(0, 5).map(({ id, at, title, application }) => (
              <li key={id}>
                <div>
                  <Link
                    className="text-link"
                    to="/candidaturas"
                    state={{ jobId: application.jobId }}
                  >
                    {title}
                  </Link>
                  <p>
                    {application.snapshot.title} ·{" "}
                    {application.snapshot.companyName}
                  </p>
                </div>
                <span className="interview-line">
                  {at < now && "Em atraso · "}
                  {formatDate(at, true)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!workspace.savedSearches.length && (
        <section className="work-section">
          <div className="section-heading">
            <h2>As tuas pesquisas</h2>
          </div>
          <div className="detail-actions">
            {workspace.savedSearches.slice(0, 5).map((search) => (
              <Button key={search.id} asChild variant="outline" size="small">
                <Link to="/explorar" state={{ searchId: search.id }}>
                  {search.name}
                </Link>
              </Button>
            ))}
            <Link
              className="text-link"
              to="/explorar"
              state={{ openSearches: true }}
            >
              Ver pesquisas guardadas
            </Link>
          </div>
        </section>
      )}
      <section className="work-section">
        <div className="section-heading">
          <div>
            <h2>Recomendações para ti</h2>
            {catalog.more && <p>Entre as vagas carregadas.</p>}
          </div>
          {recommendations.length > 0 && (
            <Link
              className="text-link"
              to="/explorar"
              state={{ mode: "profile" }}
            >
              Ver vagas para ti
            </Link>
          )}
        </div>
        {recommendations.length > 0 && (
          <JobList items={recommendations} onOpen={setSelection} />
        )}
        <CatalogFeedback showLoading showMore={false} />
        {!recommendations.length && !catalog.busy && !catalog.failed && (
          <Empty
            icon={Compass}
            title={
              catalog.jobs.length
                ? "Ainda não há recomendações"
                : "Sem vagas disponíveis"
            }
            action={
              <Button asChild variant="outline">
                <Link
                  to={
                    catalog.jobs.length || catalog.more
                      ? "/explorar"
                      : "/fontes"
                  }
                  state={{ mode: "all" }}
                >
                  {catalog.jobs.length || catalog.more
                    ? "Ver catálogo"
                    : "Ver fontes"}
                </Link>
              </Button>
            }
          >
            {catalog.jobs.length ? (
              <Link className="text-link" to="/definicoes">
                Ajustar preferências
              </Link>
            ) : null}
          </Empty>
        )}
      </section>
      {!!recentJobs.length && (
        <section className="work-section">
          <div className="section-heading">
            <h2>Novas desde a tua última visita</h2>
          </div>
          <JobList
            items={recentJobs
              .slice(0, 3)
              .map((job) => ({ job, snapshot: job }))}
            onOpen={setSelection}
          />
        </section>
      )}
      <section className="work-section">
        <div className="section-heading">
          <h2>Candidaturas recentes</h2>
          <Link className="text-link" to="/candidaturas">
            Ver candidaturas
          </Link>
        </div>
        {applications.length ? (
          <ul className="compact-list">
            {applications.slice(0, 3).map((application) => (
              <li key={application.jobId}>
                <span>
                  <strong>{application.snapshot.title}</strong>
                  <span>{application.snapshot.companyName}</span>
                </span>
                <span className="status-label status-information">
                  {applicationStatuses[application.status]}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            icon={BriefcaseBusiness}
            title="Ainda não registaste candidaturas"
          />
        )}
      </section>
      {selection && (
        <JobDetails
          key={selection.snapshot.id}
          selection={selection}
          onClose={() => setSelection(undefined)}
        />
      )}
    </>
  );
}
