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
  loadMore: () => void;
};
const CatalogContext = createContext<Catalog | undefined>(undefined);

export function useCatalog() {
  const value = useContext(CatalogContext);
  if (!value) throw new Error("Catálogo indisponível.");
  return value;
}

function useTemporary() {
  const [state, setState] = useState<{
    jobs: Job[];
    failed: boolean;
    pending: boolean;
  }>({ jobs: [], failed: false, pending: true });
  useEffect(() => {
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
  }, []);
  return state;
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const removed = useRemovedJobs();
  const [durable, setDurable] = useState<Job[]>([]);
  const temporary = useTemporary();
  const allJobs = useMemo(
    () => [...durable, ...temporary.jobs],
    [durable, temporary.jobs],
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
  const [closedIds, setClosedIds] = useState<Set<string>>(() => new Set());
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const cursor = useRef<string | null>(null);
  const loadedJobs = useRef(new Map<string, Job>());
  const byId = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setBusy(true);
      setFailed(false);
      try {
        const seen = new Set<string>();
        do {
          const page = await getCatalogPage(cursor.current, controller.signal);
          if (controller.signal.aborted) return;
          if (
            page.nextCursor &&
            (page.nextCursor === cursor.current || seen.has(page.nextCursor))
          )
            throw new Error("Cursor repetido");
          if (!cursor.current) setClosedIds(new Set(page.recentlyClosedIds));
          const isFirst = cursor.current === null;
          cursor.current = page.nextCursor;
          if (page.nextCursor) seen.add(page.nextCursor);
          if (isFirst) loadedJobs.current.clear();
          for (const job of page.jobs) loadedJobs.current.set(job.id, job);
          if (isFirst || !page.nextCursor || seen.size % 3 === 0)
            setDurable([...loadedJobs.current.values()]);
          setLoaded(true);
          setMore(!!page.nextCursor);
        } while (cursor.current);
      } catch {
        if (!controller.signal.aborted) {
          if (loadedJobs.current.size)
            setDurable([...loadedJobs.current.values()]);
          setFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load();
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <CatalogContext.Provider
      value={{
        jobs,
        byId,
        closedIds,
        loaded,
        busy,
        more,
        failed,
        temporaryFailed: temporary.failed,
        temporaryPending: temporary.pending,
        loadMore: () => {
          if (!busy) setAttempt((value) => value + 1);
        },
      }}
    >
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
