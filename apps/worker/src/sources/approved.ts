import { createITJobsAdapter } from "./adapters/itjobs";
import { createJoobleAdapter } from "./adapters/jooble";
import type { JobSourceAdapter } from "./contracts";

export const approvalCron = {
  itjobs: "31 * * * *",
  jooble: "43 * * * *",
} as const;
export type ApprovalSource = keyof typeof approvalCron;
export type ApprovalBindings = {
  ITJOBS_API_KEY?: string;
  ITJOBS_APPROVAL_REF?: string;
  ITJOBS_INTERVAL_MINUTES?: string;
  JOOBLE_API_KEY?: string;
  JOOBLE_APPROVAL_REF?: string;
  JOOBLE_INTERVAL_MINUTES?: string;
};

export function approvedAdapter(
  id: ApprovalSource,
  env: ApprovalBindings,
): JobSourceAdapter | undefined {
  const [key, approval, interval, create, floor] =
    id === "itjobs"
      ? ([
          env.ITJOBS_API_KEY,
          env.ITJOBS_APPROVAL_REF,
          env.ITJOBS_INTERVAL_MINUTES,
          createITJobsAdapter,
          240,
        ] as const)
      : ([
          env.JOOBLE_API_KEY,
          env.JOOBLE_APPROVAL_REF,
          env.JOOBLE_INTERVAL_MINUTES,
          createJoobleAdapter,
          60,
        ] as const);
  const minutes = Number(interval);
  if (
    !key?.trim() ||
    !approval?.trim() ||
    !Number.isSafeInteger(minutes) ||
    minutes < floor ||
    minutes > 43_200
  )
    return undefined;
  return {
    ...create(key),
    compliance: "APPROVED_FOR_USE",
    minimumIntervalMs: minutes * 60_000,
  };
}
