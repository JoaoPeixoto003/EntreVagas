import { geographicScope } from "@entrevagas/shared";
import { useEffect, useMemo, useState } from "react";
import {
  BriefcaseBusiness,
  CircleX,
  Compass,
  Heart,
  Inbox,
} from "lucide-react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { Empty, formatDate, PageHeading } from "../../components/ui/page";
import { useWorkspace } from "../../storage/context";
import { applicationStatuses, applicationClosed } from "../../storage/schema";
import { completeVisit, markVisit } from "../../storage/workspace";
import { CatalogFeedback } from "../catalog/catalog-feedback";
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
  const [visitLoaded, setVisitLoaded] = useState(false);
  const [lastVisit, setLastVisit] = useState<string | null>(null);
  const [visitFailed, setVisitFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void markVisit().then(
      (value) => {
        if (active) {
          setLastVisit(value);
          setVisitLoaded(true);
        }
      },
      () => {
        if (active) setVisitFailed(true);
      },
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
    if (!catalog.loaded || catalog.busy || catalog.more || catalog.failed)
      return;
    let active = true;
    void completeVisit().catch(() => {
      if (active) setVisitFailed(true);
    });
    return () => {
      active = false;
    };
  }, [catalog.busy, catalog.failed, catalog.loaded, catalog.more]);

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
  const totalDomestic = useMemo(
    () =>
      active.filter((job) => geographicScope(job) === "PORTUGAL_DOMESTIC")
        .length,
    [active],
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
      icon: Inbox,
      count: catalog.loaded
        ? `${eligible.length.toLocaleString("pt-PT")}${partial ? "+" : ""}`
        : "—",
      to: "/explorar",
      state: { status: "TO_REVIEW", mode: "profile" },
    },
    {
      label: "Candidaturas ativas",
      icon: BriefcaseBusiness,
      count: workspace.applications.filter(
        (application) => !applicationClosed(application),
      ).length,
      to: "/candidaturas",
      state: { filter: "open" },
    },
    {
      label: "Favoritos",
      icon: Heart,
      count: workspace.favorites.length,
      to: "/favoritos",
    },
    {
      label: "Descartadas",
      icon: CircleX,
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
        intro="Descobre e organiza as tuas oportunidades."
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
        {indicators.map(({ to, state, label, icon: Icon, count }) => (
          <Link key={label} to={to} state={state}>
            <span className="icon-tile">
              <Icon size={19} />
            </span>
            <span>
              <strong>{count}</strong>
              <span>{label}</span>
            </span>
          </Link>
        ))}
      </nav>
      {catalog.loaded && (
        <p className="collection-caption">
          {relevant.length.toLocaleString("pt-PT")}{" "}
          {relevant.length === 1 ? "vaga relevante" : "vagas relevantes"} para
          ti · {totalDomestic.toLocaleString("pt-PT")} vagas em Portugal
          {partial ? " na parte disponível" : ""}
        </p>
      )}
      {partial && catalog.loaded && (
        <p className="collection-caption">
          O total por analisar é provisório enquanto o catálogo está incompleto.
        </p>
      )}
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
            <p>Vagas alinhadas com as tuas áreas e competências.</p>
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
        <CatalogFeedback />
        {!recommendations.length && !catalog.busy && !catalog.failed && (
          <Empty
            icon={Compass}
            title={
              catalog.jobs.length
                ? "Ainda não há recomendações"
                : "O catálogo está à espera de vagas"
            }
            action={
              <Button asChild variant="outline">
                <Link
                  to={catalog.jobs.length ? "/explorar" : "/fontes"}
                  state={{ mode: "all" }}
                >
                  {catalog.jobs.length ? "Ver catálogo" : "Ver fontes"}
                </Link>
              </Button>
            }
          >
            {catalog.jobs.length
              ? "Explora todas as vagas ou ajusta o teu perfil nas definições."
              : "As oportunidades aparecem aqui assim que uma fonte ativa for sincronizada."}
          </Empty>
        )}
      </section>
      {visitFailed && (
        <p className="collection-caption" role="status">
          O navegador não conseguiu guardar a data da visita.
        </p>
      )}
      {visitLoaded && (
        <section className="work-section">
          <div className="section-heading">
            <div>
              <h2>Novas desde a tua última visita</h2>
              <p>
                {!lastVisit
                  ? "A primeira visita estabelece a referência do catálogo."
                  : recentJobs.length
                    ? `${recentJobs.length} ${recentJobs.length === 1 ? "vaga encontrada" : "vagas encontradas"} pelo EntreVagas desde a visita anterior${partial ? " na parte disponível" : ""}.`
                    : partial
                      ? "A lista de novas vagas ainda é provisória."
                      : "Ainda não surgiram novas vagas por analisar desde a visita anterior."}
              </p>
            </div>
          </div>
          {!!recentJobs.length && (
            <JobList
              items={recentJobs
                .slice(0, 3)
                .map((job) => ({ job, snapshot: job }))}
              onOpen={setSelection}
            />
          )}
        </section>
      )}
      <section className="work-section">
        <div className="section-heading">
          <div>
            <h2>Candidaturas recentes</h2>
            <p>Acompanha o que está em curso.</p>
          </div>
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
          >
            Abre uma vaga e regista a candidatura quando a enviares.
          </Empty>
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
