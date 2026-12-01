import type { Job } from "@entrevagas/shared";
import type { WorkspaceSnapshot } from "../../storage/opportunity";
import type { Match } from "../matching/match";

export type JobEntry = {
  snapshot: WorkspaceSnapshot;
  job?: Job;
  match?: Match;
};
