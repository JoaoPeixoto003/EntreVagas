import { createITJobsAdapter } from "./adapters/itjobs";
import type { JobSourceAdapter } from "./contracts";

export const approvalCron = {
  itjobs: "31 */4 * * *",
} as const;
export type ApprovalSource = keyof typeof approvalCron;
export type ApprovalBindings = {
  ITJOBS_API_KEY?: string;
  ITJOBS_APPROVAL_REF?: string;
  ITJOBS_INTERVAL_MINUTES?: string;
};

export function approvedAdapter(
  id: ApprovalSource | "jooble",
  env: ApprovalBindings,
): JobSourceAdapter | undefined {
  if (id !== "itjobs") return undefined;
  const { ITJOBS_API_KEY: key, ITJOBS_APPROVAL_REF: approval } = env;
  const minutes = Number(env.ITJOBS_INTERVAL_MINUTES);
  if (
    !key?.trim() ||
    !approval?.trim() ||
    !Number.isSafeInteger(minutes) ||
    minutes < 240 ||
    minutes > 43_200
  )
    return undefined;
  return {
    ...createITJobsAdapter(key),
    compliance: "APPROVED_FOR_USE",
    minimumIntervalMs: minutes * 60_000,
  };
}
