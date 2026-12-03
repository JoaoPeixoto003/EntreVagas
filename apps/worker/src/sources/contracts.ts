import type { JobContent, JobReference, Source } from "@entrevagas/shared";

export type IncomingJob = { content: JobContent; reference: JobReference };
export type SourcePage = {
  jobs: IncomingJob[];
  fetched: number;
  rejected: number;
  nextCursor: string | null;
};
export type JobSourceAdapter = {
  metadata: Pick<Source, "id" | "name" | "url" | "coverage">;
  compliance: "APPROVED_FOR_USE" | "PENDING_PERMISSION";
  minimumIntervalMs: number;
  feeds: readonly string[];
  fetchPage(feed: string, cursor: string | null): Promise<SourcePage>;
  verificationLimit?: number;
  verify?(ids: string[]): Promise<Map<string, "active" | "closed" | "unknown">>;
};
