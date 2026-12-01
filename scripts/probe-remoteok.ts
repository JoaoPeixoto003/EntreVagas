import { inspectRemoteOk } from "../apps/worker/src/sources/adapters/remoteok";

const { page, eligible, originCache } = await inspectRemoteOk();
console.log(
  JSON.stringify(
    {
      source: "remoteok",
      inspected: page.fetched,
      invalid: page.rejected,
      eligible,
      selected: page.jobs.length,
      originCache,
    },
    null,
    2,
  ),
);
