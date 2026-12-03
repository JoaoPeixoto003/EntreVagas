import { approvalCron, approvedAdapter } from "./sources/approved";
import { scheduledSync, syncSource } from "./ingestion/sync";
import { bonsCron, bonsSnapshot } from "./ingestion/bons-cache";
import { api } from "./routes/api";
import type { Bindings } from "./routes/api";
import { publishCatalogStatisticsSql } from "./repositories/catalog-statistics";

export { BonsCache } from "./ingestion/bons-cache";
export default {
  fetch: api.fetch,
  async scheduled(controller, env) {
    if (controller.cron === bonsCron) {
      if (env.BONS_ENABLED !== "false")
        await bonsSnapshot(env.BONS_CACHE, true);
      return;
    }
    if (controller.cron === "17 */4 * * *")
      await scheduledSync(env.DB, controller.scheduledTime);
    else if (controller.cron === approvalCron.itjobs) {
      const adapter = approvedAdapter("itjobs", env);
      if (adapter) await syncSource(env.DB, adapter);
    }
    await env.DB.prepare(publishCatalogStatisticsSql).run();
  },
} satisfies ExportedHandler<Bindings>;
