import { categories as allCategories } from "@entrevagas/shared";
import { useDeferredValue, useMemo, useState } from "react";
import { Compass, Heart, Search } from "lucide-react";
import { useLocation } from "react-router";
import { PageHeading, Empty } from "../../components/ui/page";
import { Button } from "../../components/ui/button";
import { useWorkspace } from "../../storage/context";
import { jobStatuses } from "../../storage/schema";
import type { JobStatus } from "../../storage/schema";
import { useCatalog } from "./context";
import { CatalogToolbar } from "./filters-ui";
import { defaultFilters, filterJobs, visibleInPortugal } from "./filters";
import type { Filters } from "./filters";
import { JobList } from "./job-list";
import type { Selection } from "./job-list";
import { createMatcher } from "../matching/match";
import type { JobEntry } from "./job-entry";
import { CatalogFeedback } from "./catalog-feedback";
import { JobDetails } from "./job-details";
import { SavedSearchControls } from "./saved-searches";
import { ManualOpportunityDialog } from "../applications/manual-opportunity";
import { hasDiscoveryProfile, profileFilters } from "./profile-discovery";
import { profileExclusions } from "../matching/match";
import type { SavedSearch } from "../../storage/search-schema";

export function Collection({ saved = false }: { saved?: boolean }) {
  const catalog = useCatalog();
  const workspace = useWorkspace();
  const location = useLocation();
  const target = location.state as {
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
    if (saved || target?.searchId) return "all";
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
      activeSearch?.filters ??
      (target?.status && Object.hasOwn(jobStatuses, target.status)
        ? { states: [target.status] }
        : {}),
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
  const searchQuery = useDeferredValue(filters.query);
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
      .map((job) => ({ job, snapshot: job }));
    const stored = jobStates
      .filter(
        (item) =>
          mode !== "profile" &&
          !catalog.byId.has(item.jobId) &&
          !item.jobId.startsWith("manual-") &&
          selectedStates?.includes(item.status),
      )
      .map(({ snapshot }) => ({ snapshot }));
    return [...available, ...stored];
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
  const filtered = Object.entries(filters).some(
    ([key, value]) =>
      key !== "sort" && (Array.isArray(value) ? !!value.length : !!value),
  );
  const includesTemporary = filters.sources?.length
    ? filters.sources.includes("bonsempregos")
    : !filters.source || filters.source === "bonsempregos";
  const resultPending = searchQuery !== filters.query;
  const loadingIndex = catalog.busy || catalog.more || catalog.failed;
  const temporaryUnavailable =
    includesTemporary && (catalog.temporaryFailed || catalog.temporaryPending);
  const favoriteJobs = useMemo(
    () => (saved ? items.map((item) => item.snapshot) : catalog.jobs),
    [saved, items, catalog.jobs],
  );
  const manual =
    selection &&
    workspace.manualJobs.find(({ id }) => id === selection.snapshot.id);
  return (
    <>
      <PageHeading
        title={saved ? "Favoritos" : "Explorar vagas"}
        intro={
          saved
            ? "Revê as oportunidades que guardaste para mais tarde."
            : "Encontra oportunidades por função, empresa ou competência."
        }
      />
      {!saved && (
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
          <Button size="small" variant="ghost" onClick={restoreProfile}>
            {mode === "profile"
              ? "Restaurar preferências"
              : "Aplicar preferências do perfil"}
          </Button>
        </div>
      )}
      {!saved && (
        <SavedSearchControls
          openInitially={target?.openSearches}
          filters={filters}
          active={activeSearch}
          onApply={applySearch}
          onClear={() => setSearchId(undefined)}
        />
      )}
      <CatalogToolbar
        filters={filters}
        setFilters={updateFilters}
        jobs={favoriteJobs}
        onReset={clearFilters}
        saved={saved}
      />
      <div className="collection-toolbar">
        <h2 aria-live="polite">
          {resultPending
            ? "A aplicar a pesquisa…"
            : !saved && !list.length && !catalog.loaded && loadingIndex
              ? catalog.failed
                ? "Catálogo indisponível"
                : "A carregar vagas…"
              : (list.length === 1
                  ? "1 vaga"
                  : `${list.length.toLocaleString("pt-PT")} vagas`) +
                (!saved && (loadingIndex || temporaryUnavailable)
                  ? " na parte disponível"
                  : "")}
        </h2>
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
          <span>
            A mostrar {limit} de {list.length.toLocaleString("pt-PT")}
          </span>
        </div>
      )}
      <CatalogFeedback includeTemporary={includesTemporary} />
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
            {filtered
              ? "Experimenta alargar os critérios ou mudar o estado selecionado."
              : saved
                ? "Quando uma oportunidade te interessar, usa o coração para a guardar aqui."
                : "As oportunidades aparecem após uma sincronização bem-sucedida das fontes ativas."}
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
    </>
  );
}
