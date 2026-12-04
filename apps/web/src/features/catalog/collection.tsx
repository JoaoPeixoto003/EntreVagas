import { categories as allCategories } from "@entrevagas/shared";
import { useEffect, useMemo, useState } from "react";
import { Compass, Heart, Search } from "lucide-react";
import { Link, useLocation } from "react-router";
import { PageHeading, Empty, formatCount } from "../../components/ui/page";
import { Button } from "../../components/ui/button";
import { useWorkspace } from "../../storage/context";
import { jobStatuses } from "../../storage/schema";
import type { JobStatus } from "../../storage/schema";
import { CatalogContext, useCatalogSession, useCatalogTotals } from "./context";
import { catalogSearchRequest } from "./search-request";
import { isTemporaryReference } from "../../storage/job-reference";
import { CatalogToolbar } from "./filters-ui";
import { defaultFilters, filterJobs, visibleInPortugal } from "./filters";
import type { Filters } from "./filters";
import { JobList } from "./job-list";
import type { Selection } from "./job-list";
import { createMatcher } from "../matching/match";
import type { JobEntry } from "./job-entry";
import { CatalogFeedback, PartialCatalog } from "./catalog-feedback";
import { JobDetails } from "./job-details";
import { SavedSearchControls } from "./saved-searches";
import { ManualOpportunityDialog } from "../applications/manual-opportunity";
import { hasDiscoveryProfile, profileFilters } from "./profile-discovery";
import { profileExclusions } from "../matching/match";
import type { SavedSearch } from "../../storage/search-schema";

export function Collection({ saved = false }: { saved?: boolean }) {
  const workspace = useWorkspace();
  const totals = useCatalogTotals(!saved);
  const hasProfile = workspace.profile !== null;
  const location = useLocation();
  const target = location.state as {
    query?: string;
    status?: JobStatus;
    searchId?: string;
    openSearches?: boolean;
    domesticOnly?: boolean;
    mode?: "all" | "profile";
  } | null;
  const [searchId, setSearchId] = useState(target?.searchId);
  const activeSearch = !saved
    ? workspace.savedSearches.find(({ id }) => id === searchId)
    : undefined;
  const [mode, setMode] = useState<"profile" | "all">(() => {
    if (saved || !hasProfile || target?.searchId) return "all";
    if (target?.mode || target?.domesticOnly) return target.mode ?? "all";
    try {
      if (localStorage.getItem("entrevagas.discoveryMode") === "all")
        return "all";
    } catch {
      /* Storage is optional for discovery. */
    }
    return hasDiscoveryProfile(workspace.profile, workspace.preferences)
      ? "profile"
      : "all";
  });
  const defaults = useMemo(
    () =>
      mode === "profile"
        ? profileFilters(workspace.profile, workspace.preferences)
        : defaultFilters,
    [mode, workspace.profile, workspace.preferences],
  );
  const [overrides, setOverrides] = useState<Partial<Filters>>(
    () =>
      activeSearch?.filters ?? {
        ...(target?.status && Object.hasOwn(jobStatuses, target.status)
          ? { states: [target.status] }
          : {}),
        ...(!saved && typeof target?.query === "string"
          ? { query: target.query.trim().slice(0, 180) }
          : {}),
      },
  );
  const filters = useMemo(
    () => ({ ...defaults, ...overrides }),
    [defaults, overrides],
  );
  const excluded = useMemo(
    () => profileExclusions(workspace.preferences),
    [workspace.preferences],
  );
  function changeMode(value: typeof mode) {
    setMode(value);
    setSearchId(undefined);
    setOverrides({});
    setLimit(30);
    try {
      localStorage.setItem("entrevagas.discoveryMode", value);
    } catch {
      /* Storage is optional for discovery. */
    }
  }
  function restoreProfile() {
    changeMode("profile");
  }
  function clearFilters() {
    setSearchId(undefined);
    setOverrides({
      ...defaultFilters,
      categories: undefined,
      models: undefined,
      allowUnknownLocation: false,
      allowUnknownModel: false,
      allowUnknownExperience: false,
      sort: filters.sort,
    });
    setLimit(30);
  }
  const selectedCategories = filters.categories?.length
    ? filters.categories
    : filters.category
      ? [filters.category]
      : [];
  const [searchQuery, setSearchQuery] = useState(filters.query);
  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(filters.query), 250);
    return () => clearTimeout(timer);
  }, [filters.query]);
  const selectedStates = filters.states;
  const applied = useMemo(
    () => new Set(workspace.applications.map(({ jobId }) => jobId)),
    [workspace.applications],
  );
  const scope = selectedStates?.length === 1 ? selectedStates[0] : "";
  const [limit, setLimit] = useState(30);
  function updateFilters(value: Filters) {
    const changed: Partial<Filters> = Object.fromEntries(
      Object.entries(value).filter(
        ([key, next]) => next !== filters[key as keyof Filters],
      ),
    );
    if (
      value.district !== filters.district ||
      value.municipality !== filters.municipality
    )
      changed.allowUnknownLocation = false;
    if (value.model !== filters.model || value.models !== filters.models)
      changed.allowUnknownModel = false;
    if (
      value.experience !== filters.experience ||
      value.experienceLevels !== filters.experienceLevels
    )
      changed.allowUnknownExperience = false;
    setOverrides((previous) => ({ ...previous, ...changed }));
    setLimit(30);
  }
  function applySearch(item: SavedSearch) {
    setSearchId(item.id);
    setMode("all");
    setOverrides(item.filters);
    setLimit(30);
  }
  const [selection, setSelection] = useState<Selection>();
  const favoriteSnapshots = workspace.favorites;
  const jobStates = workspace.jobStates;
  const includesTemporary = filters.sources?.length
    ? filters.sources.includes("bonsempregos")
    : !filters.source || filters.source === "bonsempregos";
  const privateSearch = saved || !!activeSearch;
  const publicQuery = privateSearch ? "" : searchQuery;
  const search = catalogSearchRequest(
    publicQuery,
    privateSearch || mode === "profile" ? undefined : filters,
  );
  const localStatesOnly =
    !!selectedStates?.length && !selectedStates.includes("TO_REVIEW");
  const remotePages = !saved && !localStatesOnly;
  const catalog = useCatalogSession(
    search,
    remotePages,
    remotePages ||
      (saved &&
        favoriteSnapshots.some(({ snapshot }) =>
          isTemporaryReference(snapshot),
        )),
  );
  const items = useMemo<JobEntry[]>(() => {
    const states = new Map(jobStates.map((item) => [item.jobId, item.status]));
    if (saved)
      return [...favoriteSnapshots]
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        .map(({ snapshot }) => {
          const job = catalog.byId.get(snapshot.id);
          return job ? { job, snapshot: job } : { snapshot };
        });
    const favorites = new Set(favoriteSnapshots.map((item) => item.jobId));
    const available = catalog.jobs
      .filter(
        (job) =>
          visibleInPortugal(job, filters.international) &&
          (mode !== "profile" || !excluded(job)),
      )
      .filter(
        (job) =>
          !(
            target?.status === "TO_REVIEW" &&
            selectedStates?.includes("TO_REVIEW") &&
            applied.has(job.id)
          ),
      )
      .filter(
        (job) =>
          !selectedStates?.length ||
          selectedStates.some((state) =>
            state === "SAVED"
              ? favorites.has(job.id)
              : (states.get(job.id) ?? "TO_REVIEW") === state,
          ),
      )
      .map((job) => ({
        job,
        snapshot: job,
        publicTextMatched: !!publicQuery.trim() && !isTemporaryReference(job),
      }));
    const stored = jobStates
      .filter(
        (item) =>
          mode !== "profile" &&
          !catalog.byId.has(item.jobId) &&
          !item.jobId.startsWith("manual-") &&
          selectedStates?.includes(item.status),
      )
      .map(({ snapshot }) => ({ snapshot }));
    const present = new Set(
      [...available, ...stored].map(({ snapshot }) => snapshot.id),
    );
    const savedEntries = selectedStates?.includes("SAVED")
      ? favoriteSnapshots
          .filter(({ jobId }) => !present.has(jobId))
          .map(({ snapshot }) => ({ snapshot }))
      : [];
    return [...available, ...stored, ...savedEntries];
  }, [
    catalog.byId,
    catalog.jobs,
    favoriteSnapshots,
    jobStates,
    saved,
    selectedStates,
    filters.international,
    mode,
    excluded,
    applied,
    target?.status,
    publicQuery,
  ]);
  const matcher = useMemo(
    () =>
      createMatcher(workspace.profile, {
        ...workspace.preferences,
        internationalRemote: filters.international,
      }),
    [workspace.profile, workspace.preferences, filters.international],
  );
  const hasAffinity = filters.sort === "match" || !!filters.match;
  const list = useMemo(
    () =>
      filterJobs(
        items,
        { ...filters, query: searchQuery },
        undefined,
        hasAffinity ? matcher : undefined,
      ),
    [items, filters, searchQuery, hasAffinity, matcher],
  );
  const shown = list
    .slice(0, limit)
    .map((item) =>
      !hasAffinity && item.job ? { ...item, match: matcher(item.job) } : item,
    );
  const hasFilters = Object.entries(filters).some(
    ([key, value]) =>
      key !== "international" &&
      key !== "sort" &&
      (Array.isArray(value) ? !!value.length : !!value),
  );
  const filtered = hasFilters || filters.international;
  const resultPending = searchQuery !== filters.query;
  const loadingIndex =
    catalog.busy || catalog.more || catalog.failed || catalog.refineRequired;
  const temporaryUnavailable =
    includesTemporary && (catalog.temporaryFailed || catalog.temporaryPending);
  const partial = !saved && (loadingIndex || temporaryUnavailable);
  const showingCount =
    !resultPending && (saved || catalog.loaded || list.length > 0);
  const scopedOnly = mode === "all" && !hasFilters;
  const scopedTotal =
    scopedOnly && totals
      ? filters.international
        ? totals.active
        : totals.domestic
      : undefined;
  const filteredTotal =
    scopedTotal ??
    (showingCount &&
    remotePages &&
    catalog.firstPageComplete &&
    !partial &&
    !selectedStates?.length
      ? list.length
      : undefined);
  // Results and statistics are requested independently. If a listing was
  // published between requests, the loaded rows take precedence.
  const resultTotal =
    filteredTotal !== undefined && filteredTotal >= list.length
      ? filteredTotal
      : undefined;
  const loadedSuffix =
    shown.length !== list.length
      ? ` · ${formatCount(list.length)} carregadas`
      : "";
  const resultScope =
    scopedOnly &&
    !filters.international &&
    totals &&
    totals.domestic !== totals.active
      ? " em Portugal"
      : "";
  const progress =
    resultTotal === undefined
      ? `A mostrar ${formatCount(shown.length)} ${shown.length === 1 ? "vaga" : "vagas"}${loadedSuffix} · ${scopedOnly ? "Total indisponível" : "Total filtrado indisponível"}`
      : `A mostrar ${formatCount(shown.length)} de ${formatCount(resultTotal)} ${resultTotal === 1 ? "vaga" : "vagas"}${resultScope}${loadedSuffix}`;
  const favoriteJobs = useMemo(
    () => (saved ? items.map((item) => item.snapshot) : catalog.jobs),
    [saved, items, catalog.jobs],
  );
  const manual =
    selection &&
    workspace.manualJobs.find(({ id }) => id === selection.snapshot.id);
  return (
    <CatalogContext.Provider value={catalog}>
      <PageHeading
        title={saved ? "Favoritos" : "Explorar vagas"}
        action={
          !hasProfile && (
            <Button asChild variant="outline">
              <Link to="/inicio">Configurar perfil</Link>
            </Button>
          )
        }
      />
      <section className="discovery-panel" aria-label="Pesquisa e filtros">
        <label className="search-box">
          <Search size={19} aria-hidden="true" />
          <span className="sr-only">
            {saved ? "Pesquisar favoritos" : "Pesquisar vagas"}
          </span>
          <input
            type="search"
            value={filters.query}
            maxLength={180}
            placeholder={
              saved ? "Pesquisar favoritos…" : "Função, empresa ou competência"
            }
            onChange={(event) =>
              updateFilters({ ...filters, query: event.target.value })
            }
          />
        </label>
        {!saved && hasProfile && (
          <div className="discovery-controls">
            <div
              className="discovery-modes"
              role="group"
              aria-label="Modo de descoberta"
            >
              <Button
                size="small"
                variant="ghost"
                aria-pressed={mode === "profile"}
                onClick={() => {
                  if (mode !== "profile") restoreProfile();
                }}
              >
                Para ti
              </Button>
              <Button
                size="small"
                variant="ghost"
                aria-pressed={mode === "all"}
                onClick={() => changeMode("all")}
              >
                Todas as vagas
              </Button>
            </div>
            <Button size="small" variant="ghost" onClick={restoreProfile}>
              {mode === "profile"
                ? "Restaurar preferências"
                : "Aplicar preferências do perfil"}
            </Button>
            {mode === "profile" &&
              selectedCategories.some((area) => area !== "unknown") && (
                <label className="scope-check">
                  <input
                    type="checkbox"
                    checked={selectedCategories.includes("unknown")}
                    onChange={(event) => {
                      const approvedAreas = filters.categories ?? [];
                      const categories = approvedAreas.length
                        ? approvedAreas.filter((area) => area !== "unknown")
                        : allCategories.filter(
                            (area) => area === filters.category,
                          );
                      updateFilters({
                        ...filters,
                        category: "",
                        categories: event.target.checked
                          ? [...categories, "unknown"]
                          : categories,
                      });
                    }}
                  />
                  Incluir vagas sem área identificada
                </label>
              )}
          </div>
        )}
        <CatalogToolbar
          filters={filters}
          setFilters={updateFilters}
          jobs={favoriteJobs}
          onReset={clearFilters}
          saved={saved}
        />
        {!saved && hasProfile && (
          <SavedSearchControls
            openInitially={target?.openSearches}
            filters={filters}
            active={activeSearch}
            onApply={applySearch}
            onClear={() => setSearchId(undefined)}
          />
        )}
      </section>
      <div className="collection-toolbar">
        <div className="result-count">
          <h2 aria-live="polite">
            {totals
              ? totals.active === 1
                ? "1 vaga disponível"
                : `${formatCount(totals.active)} vagas disponíveis`
              : resultPending
                ? "A pesquisar…"
                : !showingCount && loadingIndex
                  ? catalog.failed
                    ? "Catálogo indisponível"
                    : "A carregar vagas…"
                  : list.length === 1
                    ? !saved && partial
                      ? "1 vaga carregada"
                      : "1 vaga"
                    : `${formatCount(list.length)} vagas${!saved && partial ? " carregadas" : ""}`}
          </h2>
          {showingCount &&
            partial &&
            (!totals ||
              catalog.failed ||
              temporaryUnavailable ||
              catalog.refineRequired) && (
              <PartialCatalog includeTemporary={includesTemporary} />
            )}
          {!saved && (
            <p className="result-progress" role="status">
              {resultPending
                ? totals && "A pesquisar…"
                : showingCount && progress}
            </p>
          )}
        </div>
        <div className="collection-selects">
          {!saved && (
            <label className="sort-control">
              Estado
              <select
                value={
                  selectedStates && selectedStates.length > 1
                    ? "multiple"
                    : scope
                }
                onChange={(event) => {
                  const value = event.target.value as JobStatus | "SAVED" | "";
                  updateFilters({
                    ...filters,
                    states: value ? [value] : undefined,
                  });
                }}
              >
                <option value="">Todos</option>
                {!!selectedStates && selectedStates.length > 1 && (
                  <option value="multiple" disabled>
                    Vários estados
                  </option>
                )}
                <option value="SAVED">Guardadas</option>
                {Object.entries(jobStatuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="sort-control">
            Ordenar
            <select
              value={filters.sort}
              onChange={(event) =>
                updateFilters({
                  ...filters,
                  sort: event.target.value as Filters["sort"],
                })
              }
            >
              <option value="recent">Mais recentes</option>
              <option value="match">Maior afinidade</option>
              <option value="salary">Salário em euros</option>
              <option value="company">Nome da empresa</option>
            </select>
          </label>
        </div>
      </div>
      {!!list.length && <JobList items={shown} onOpen={setSelection} />}
      {limit < list.length && (
        <div className="catalog-feedback">
          <Button
            variant="outline"
            onClick={() => setLimit((value) => value + 30)}
          >
            Mostrar mais vagas
          </Button>
          {saved && (
            <span>
              {formatCount(limit)} de {formatCount(list.length)}
            </span>
          )}
        </div>
      )}
      <CatalogFeedback showMore={limit >= list.length} />
      {!list.length &&
        !resultPending &&
        (saved || (!loadingIndex && !temporaryUnavailable)) && (
          <Empty
            icon={filtered ? Search : saved ? Heart : Compass}
            title={
              filtered
                ? "Sem vagas com estes filtros"
                : saved
                  ? "Ainda não tens favoritos"
                  : "Sem vagas disponíveis"
            }
            action={
              filtered ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    clearFilters();
                  }}
                >
                  Limpar pesquisa
                </Button>
              ) : undefined
            }
          >
            {filtered ? null : saved ? (
              "Usa o coração junto a uma vaga para a guardar."
            ) : (
              <Link className="text-link" to="/fontes">
                Consultar fontes
              </Link>
            )}
          </Empty>
        )}
      {selection && manual && (
        <ManualOpportunityDialog
          item={manual}
          trigger={selection.trigger}
          onClose={() => setSelection(undefined)}
        />
      )}
      {selection && !manual && (
        <JobDetails
          key={selection.snapshot.id}
          selection={selection}
          onClose={() => setSelection(undefined)}
        />
      )}
    </CatalogContext.Provider>
  );
}
