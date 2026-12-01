import { approvalCron, approvedAdapter } from "./sources/approved";
import { scheduledSync, syncSource } from "./ingestion/sync";
import { bonsCron, bonsSnapshot } from "./ingestion/bons-cache";
import { api } from "./routes/api";
import type { Bindings } from "./routes/api";

export { BonsCache } from "./ingestion/bons-cache";
export default {
  fetch: api.fetch,
  async scheduled(controller, env) {
    if (controller.cron === bonsCron && env.BONS_ENABLED !== "false")
      await bonsSnapshot(env.BONS_CACHE, true);
    else if (controller.cron === "17 */4 * * *")
      await scheduledSync(env.DB, controller.scheduledTime);
    else {
      const id = Object.keys(approvalCron).find(
        (key) =>
          approvalCron[key as keyof typeof approvalCron] === controller.cron,
      ) as keyof typeof approvalCron | undefined;
      const adapter = id && approvedAdapter(id, env);
      if (adapter) await syncSource(env.DB, adapter);
    }
  },
} satisfies ExportedHandler<Bindings>;
