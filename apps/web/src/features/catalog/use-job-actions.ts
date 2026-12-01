import type { WorkspaceSnapshot } from "../../storage/opportunity";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import { jobStatuses } from "../../storage/schema";
import type { JobStatus } from "../../storage/schema";
import {
  changeJobStatus,
  setFavorite,
  undoJobStatus,
} from "../../storage/workspace";

export function useJobActions(job: WorkspaceSnapshot) {
  const workspace = useWorkspace();
  const { run, notify } = useWorkspaceActions();
  const favorite = workspace.favorites.some((item) => item.jobId === job.id);
  const application = workspace.applications.find(
    (item) => item.jobId === job.id,
  );
  const status =
    workspace.jobStates.find((item) => item.jobId === job.id)?.status ??
    "TO_REVIEW";

  return {
    favorite,
    status,
    application,
    toggle() {
      void run(
        () => setFavorite(job, !favorite),
        () =>
          notify({
            text: favorite
              ? "Removida dos favoritos."
              : "Guardada nos favoritos.",
            undo: async () => {
              await run(
                () => setFavorite(job, favorite),
                () => notify({ text: "Alteração anulada." }),
              );
            },
          }),
      );
    },
    setStatus(next: JobStatus) {
      void run(
        () => changeJobStatus(job, next),
        (previous) => {
          if (previous === next) return;
          notify({
            text:
              next === "DISCARDED"
                ? "Vaga descartada."
                : `Estado atualizado para «${jobStatuses[next]}».`,
            undo: async () => {
              await run(
                () => undoJobStatus(job, next, previous),
                (changed) =>
                  notify({
                    text: changed
                      ? "Alteração anulada."
                      : "O estado já foi alterado entretanto.",
                  }),
              );
            },
          });
        },
      );
    },
  };
}
