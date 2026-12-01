import { jobSnapshot } from "@entrevagas/shared";
import { workspaceSnapshot } from "./opportunity";
import type { WorkspaceSnapshot } from "./opportunity";

export function isTemporaryReference(
  job: Pick<WorkspaceSnapshot, "id" | "sourceReferences" | "sourceUrl">,
) {
  if (job.id.startsWith("manual-")) return false;
  const fromBons = (url: string | null) => {
    if (!url) return false;
    try {
      const host = new URL(url).hostname;
      return host === "bonsempregos.com" || host === "www.bonsempregos.com";
    } catch {
      return false;
    }
  };
  return (
    job.id.startsWith("bons-") ||
    fromBons(job.sourceUrl) ||
    job.sourceReferences.some(
      (ref) =>
        ref.sourceId.toLowerCase() === "bonsempregos" || fromBons(ref.url),
    )
  );
}

export function redactedJobReference(jobId: string): WorkspaceSnapshot {
  return {
    id: jobId,
    title: "Anúncio retirado",
    companyName: "Fonte indisponível",
    sourceUrl: null,
    sourceReferences: [],
  };
}

export function persistentJobReference(
  job: WorkspaceSnapshot,
): WorkspaceSnapshot {
  if (!job.sourceUrl || !isTemporaryReference(job))
    return workspaceSnapshot.parse(job);
  const root = "https://www.bonsempregos.com/";
  return jobSnapshot.parse({
    id: job.id,
    title: "Vaga acompanhada",
    companyName: "Bons Empregos",
    sourceUrl: root,
    sourceReferences: [
      {
        sourceId: "bonsempregos",
        sourceName: "Bons Empregos",
        externalId: job.id,
        url: root,
      },
    ],
  });
}

export function reusableApplicationMetadata(snapshot: WorkspaceSnapshot) {
  return (
    snapshot.id.startsWith("manual-") ||
    (snapshot.sourceReferences.length > 0 &&
      !isTemporaryReference(snapshot) &&
      snapshot.sourceReferences.every(
        ({ sourceId }) => sourceId === "jobicy" || sourceId === "okemprego",
      ))
  );
}
