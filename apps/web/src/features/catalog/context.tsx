import { useRemovedJobs } from "../../storage/context";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { Job } from "@entrevagas/shared";
import {
  CatalogHttpError,
  getCatalogPage,
  getCatalogStats,
  getCatalogTotals,
  getSourceStatuses,
  getTemporaryCatalog,
} from "../../services/catalog";

type Catalog = {
  jobs: Job[];
  byId: Map<string, Job>;
  closedIds: Set<string>;
  loaded: boolean;
  busy: boolean;
  failed: boolean;
  more: boolean;
  temporaryFailed: boolean;
  temporaryPending: boolean;
  refineRequired: boolean;
  firstPageComplete: boolean;
  loadMore: () => void;
};
export const CatalogContext = createContext<Catalog | undefined>(undefined);

export function useCatalog() {
  const value = useContext(CatalogContext);
  if (!value) throw new Error("Catálogo indisponível.");
  return value;
}

function useTemporary(enabled: boolean) {
  const [state, setState] = useState<{
    jobs: Job[];
    failed: boolean;
    pending: boolean;
  }>({ jobs: [], failed: false, pending: true });
  useEffect(() => {
    if (!enabled) {
      queueMicrotask(() =>
        setState({ jobs: [], failed: false, pending: true }),
      );
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let wallDeadline = 0;
    let monotonicDeadline = 0;
    let loading = false;
    let disabled = false;
    let failures = 0;
    let retryDelay = 60_000;
    const remaining = () =>
      Math.min(
        wallDeadline - Date.now(),
        monotonicDeadline - performance.now(),
      );
    function waitForExpiry() {
      const left = remaining();
      if (left > 0) timer = setTimeout(waitForExpiry, Math.ceil(left));
      else void refresh();
    }
    async function refresh() {
      if (disabled || loading || controller.signal.aborted) return;
      clearTimeout(timer);
      loading = true;
      if (remaining() <= 0)
        setState((previous) =>
          previous.jobs.length
            ? { ...previous, jobs: [], pending: true }
            : previous,
        );
      const started = performance.now();
      try {
        const response = await getTemporaryCatalog(controller.signal);
        if (controller.signal.aborted) return;
        failures = 0;
        retryDelay = 60_000;
        disabled = response.enabled === false;
        const ttl = response.expiresAt
          ? Math.max(
              0,
              Math.min(
                3_600_000,
                Date.parse(response.expiresAt) -
                  (response.serverTime
                    ? Date.parse(response.serverTime)
                    : Date.now()) -
                  (performance.now() - started),
              ),
            )
          : 0;
        wallDeadline = Date.now() + ttl;
        monotonicDeadline = performance.now() + ttl;
        setState({
          jobs: ttl > 0 && !disabled ? response.jobs : [],
          failed:
            !disabled &&
            (response.enabled === true || !!response.expiresAt) &&
            ttl === 0,
          pending: false,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        failures++;
        retryDelay = Math.max(
          Math.min(60_000 * 2 ** (failures - 1), 900_000),
          error instanceof CatalogHttpError ? (error.retryAfterMs ?? 0) : 0,
        );
        setState({ jobs: [], failed: true, pending: false });
        wallDeadline = 0;
        monotonicDeadline = 0;
      } finally {
        loading = false;
        if (!controller.signal.aborted && !disabled) {
          const left = remaining();
          timer = setTimeout(
            waitForExpiry,
            left > 0 ? Math.ceil(left) : retryDelay,
          );
        }
      }
    }
    const resume = () => {
      if (
        document.visibilityState === "visible" &&
        wallDeadline &&
        remaining() <= 0
      )
        void refresh();
    };
    queueMicrotask(() => void refresh());
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
    };
  }, [enabled]);
  return state;
}

export function useCatalogSession(
  search = "",
  enabled = true,
  temporaryEnabled = enabled,
) {
  const removed = useRemovedJobs();
  const [page, setPage] = useState<{
    search: string;
    jobs: Job[];
    closedIds: Set<string>;
    loaded: boolean;
    busy: boolean;
    failed: boolean;
    more: boolean;
    temporaryUnavailable: boolean;
    refineRequired: boolean;
    firstPageComplete: boolean;
  }>();
  const current = enabled && page?.search === search ? page : undefined;
  const durable = current?.jobs;
  const temporary = useTemporary(temporaryEnabled);
  const allJobs = useMemo(
    () => [...(durable ?? []), ...(temporaryEnabled ? temporary.jobs : [])],
    [durable, temporary.jobs, temporaryEnabled],
  );
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setClock(Date.now());
    const timer = setInterval(refresh, 60_000);
    const resume = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  const jobs = useMemo(() => {
    if (
      !allJobs.some(
        ({ id, expiresAt, temporaryUntil }) =>
          removed.has(id) ||
          (expiresAt && Date.parse(expiresAt) <= clock) ||
          (temporaryUntil && Date.parse(temporaryUntil) <= clock),
      )
    )
      return allJobs;
    return allJobs.filter(
      ({ id, expiresAt, temporaryUntil }) =>
        !removed.has(id) &&
        (!expiresAt || Date.parse(expiresAt) > clock) &&
        (!temporaryUntil || Date.parse(temporaryUntil) > clock),
    );
  }, [allJobs, clock, removed]);
  const byId = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const loadMore = useRef<() => void>(undefined);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const seen = new Set<string>();
    const loadedJobs = new Map<string, Job>();
    const closedIds = new Set<string>();
    let cursor: string | null = null;
    let loaded = false;
    let running = false;
    let temporaryUnavailable = false;
    let refineRequired = false;
    let firstPageComplete = false;
    let expiryTimer: ReturnType<typeof setTimeout>;
    const publish = (busy: boolean, failed: boolean) =>
      setPage({
        search,
        jobs: [...loadedJobs.values()],
        closedIds,
        loaded,
        busy,
        failed,
        more: !!cursor,
        temporaryUnavailable,
        refineRequired,
        firstPageComplete,
      });

    function scheduleExpiry() {
      clearTimeout(expiryTimer);
      const now = Date.now();
      let next = Infinity;
      let removed = false;
      for (const [id, job] of loadedJobs) {
        if (!job.temporaryUntil) continue;
        const expires = Date.parse(job.temporaryUntil);
        if (expires <= now) {
          loadedJobs.delete(id);
          removed = true;
        } else next = Math.min(next, expires);
      }
      if (removed)
        setPage((previous) =>
          previous?.search === search
            ? { ...previous, jobs: [...loadedJobs.values()] }
            : previous,
        );
      if (Number.isFinite(next))
        expiryTimer = setTimeout(scheduleExpiry, next - now);
    }

    async function load() {
      if (running || controller.signal.aborted || (loaded && !cursor)) return;
      running = true;
      publish(true, false);
      try {
        const response = await getCatalogPage(
          cursor,
          controller.signal,
          search,
        );
        if (controller.signal.aborted) return;
        if (response.nextCursor && seen.has(response.nextCursor))
          throw new Error("Cursor repetido");
        if (!loaded)
          for (const id of response.recentlyClosedIds) closedIds.add(id);
        cursor = response.nextCursor;
        temporaryUnavailable = !!response.temporaryUnavailable;
        refineRequired = !!response.refineRequired;
        firstPageComplete = !loaded && !cursor && !refineRequired;
        if (cursor) seen.add(cursor);
        for (const job of response.jobs) loadedJobs.set(job.id, job);
        scheduleExpiry();
        loaded = true;
        publish(false, false);
      } catch {
        if (!controller.signal.aborted) publish(false, true);
      } finally {
        running = false;
      }
    }

    document.addEventListener("visibilitychange", scheduleExpiry);
    loadMore.current = () => void load();
    queueMicrotask(() => void load());
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", scheduleExpiry);
      clearTimeout(expiryTimer);
      loadMore.current = undefined;
    };
  }, [search, enabled]);

  return {
    jobs,
    byId,
    closedIds: current?.closedIds ?? new Set<string>(),
    loaded: current?.loaded ?? !enabled,
    busy: current?.busy ?? enabled,
    failed: current?.failed ?? false,
    more: current?.more ?? false,
    refineRequired: current?.refineRequired ?? false,
    firstPageComplete: current?.firstPageComplete ?? false,
    temporaryFailed:
      !!current?.temporaryUnavailable || (temporaryEnabled && temporary.failed),
    temporaryPending: temporaryEnabled && temporary.pending,
    loadMore: () => loadMore.current?.(),
  };
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const catalog = useCatalogSession();
  return (
    <CatalogContext.Provider value={catalog}>
      {children}
    </CatalogContext.Provider>
  );
}

function useSourceResource<T>(request: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{
    data?: T;
    failed?: boolean;
  }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      if (controller.signal.aborted) return;
      let delay = 60_000;
      try {
        const data = await request(controller.signal);
        if (!controller.signal.aborted) setState({ data });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({ failed: true });
        delay = Math.max(
          120_000,
          error instanceof CatalogHttpError ? (error.retryAfterMs ?? 0) : 0,
        );
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, delay);
    }
    function poll() {
      if (document.visibilityState === "visible") void load();
      else timer = setTimeout(poll, 60_000);
    }
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setState({});
      void load();
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt, request]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}

export function useCatalogTotals(enabled: boolean) {
  const [totals, setTotals] =
    useState<Awaited<ReturnType<typeof getCatalogTotals>>>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout>;
    let refresh: ReturnType<typeof setTimeout>;
    async function load() {
      const started = Date.now();
      try {
        const data = await getCatalogTotals(controller.signal);
        if (controller.signal.aborted) return;
        const remaining = data?.validUntil
          ? Date.parse(data.validUntil) - Date.now()
          : Infinity;
        setTotals(remaining > 0 ? data : null);
        if (Number.isFinite(remaining) && remaining < 2_147_483_647) {
          expiry = setTimeout(() => setTotals(null), Math.max(0, remaining));
          refresh = setTimeout(
            () => void load(),
            Math.max(remaining, 30_000 - (Date.now() - started)),
          );
        }
      } catch {
        if (!controller.signal.aborted) setTotals(null);
      }
    }
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load();
    });
    return () => {
      controller.abort();
      clearTimeout(expiry);
      clearTimeout(refresh);
    };
  }, [enabled]);
  return enabled ? totals : null;
}

export function useSources() {
  const statuses = useSourceResource(getSourceStatuses);
  const coverage = useSourceResource(getCatalogStats);
  return {
    sources: statuses.data,
    stats: coverage.data,
    sourcesFailed: statuses.failed,
    statsFailed: coverage.failed,
    retrySources: statuses.retry,
    retryStats: coverage.retry,
  };
}
