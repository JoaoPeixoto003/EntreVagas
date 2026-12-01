import { getCatalogRemovals } from "../services/catalog";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { liveQuery } from "dexie";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { applyCatalogRemovals, db, readWorkspace } from "./workspace";
import type { Workspace } from "./schema";
import { Button } from "../components/ui/button";

type Notice = { text: string; error?: boolean; undo?: () => Promise<void> };
const workspaceContext = createContext<Workspace | undefined>(undefined);
const noticeContext = createContext<(notice: Notice) => void>(() => {});

const removalsContext = createContext<ReadonlySet<string>>(new Set());

export function useRemovedJobs() {
  return useContext(removalsContext);
}

export function useWorkspace() {
  const value = useContext(workspaceContext);
  if (!value) throw new Error("Espaço de trabalho indisponível.");
  return value;
}

export function useWorkspaceActions() {
  const notify = useContext(noticeContext);
  return useMemo(
    () => ({
      notify,
      async run<T>(action: () => Promise<T>, onSuccess?: (value: T) => void) {
        try {
          const result = await action();
          onSuccess?.(result);
          return result;
        } catch {
          notify({
            text: "Não foi possível guardar a alteração neste navegador. Tenta novamente.",
            error: true,
          });
        }
      },
    }),
    [notify],
  );
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<Notice>();
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      if (!globalThis.indexedDB) {
        setFailed(true);
        return;
      }
    } catch {
      setFailed(true);
      return;
    }
    const subscription = liveQuery(() =>
      Promise.all([
        readWorkspace(),
        db.removedJobs.toCollection().primaryKeys(),
      ]),
    ).subscribe({
      next: ([value, ids]) => {
        setWorkspace(value);
        setRemoved(new Set(ids));
        setFailed(false);
      },
      error: () => setFailed(true),
    });
    return () => subscription.unsubscribe();
  }, [attempt]);

  const hasProfile = workspace?.profile != null;
  useEffect(() => {
    if (!hasProfile) return;
    const controller = new AbortController();
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void getCatalogRemovals(controller.signal)
        .then((ids) => {
          if (!controller.signal.aborted) return applyCatalogRemovals(ids);
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = setInterval(refresh, 300_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [hasProfile]);
  return (
    <noticeContext.Provider value={setNotice}>
      {failed ? (
        <section className="standalone-state">
          <CircleAlert />
          <h1>Armazenamento indisponível</h1>
          <p>
            O EntreVagas precisa de acesso ao armazenamento local do navegador.
            Verifica as definições de privacidade e tenta novamente.
          </p>
          <Button
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            Tentar novamente
          </Button>
        </section>
      ) : workspace ? (
        <workspaceContext.Provider value={workspace}>
          <removalsContext.Provider value={removed}>
            {children}
          </removalsContext.Provider>
        </workspaceContext.Provider>
      ) : (
        <p className="standalone-state" role="status">
          A abrir o teu espaço…
        </p>
      )}
      {notice && (
        <div
          className="notice"
          onFocus={(event) => {
            if (
              event.relatedTarget instanceof HTMLElement &&
              !event.currentTarget.contains(event.relatedTarget)
            )
              previousFocus.current = event.relatedTarget;
          }}
        >
          <span
            className="notice-message"
            role={notice.error ? "alert" : "status"}
          >
            {notice.error ? (
              <CircleAlert size={18} />
            ) : (
              <CircleCheck size={18} />
            )}
            <span>{notice.text}</span>
          </span>
          {notice.undo && (
            <Button
              size="small"
              variant="outline"
              onClick={() => void notice.undo?.()}
            >
              Anular
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            aria-label="Fechar notificação"
            onClick={() => {
              setNotice(undefined);
              previousFocus.current?.focus();
            }}
          >
            <X size={17} />
          </Button>
        </div>
      )}
    </noticeContext.Provider>
  );
}
