import {
  publicationBons,
  publicationITJobsCutoff,
  publicationSources,
} from "./routes/publication";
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
    if (env.CATALOG_PAUSED === "true") return;
    const scoped = env.PUBLICATION_PERIMETER === "true";
    const sources = publicationSources(env);
    if (controller.cron === bonsCron) {
      if (publicationBons(env)) await bonsSnapshot(env.BONS_CACHE, true);
      return;
    }
    const cutoff = scoped && publicationITJobsCutoff(env);
    if (cutoff)
      await env.DB.prepare(
        `
        DELETE FROM jobs WHERE first_seen_at<=? AND EXISTS (
          SELECT 1 FROM job_sources WHERE job_id=jobs.id AND source_id='itjobs'
        )
      `,
      )
        .bind(cutoff)
        .run();
    if (
      controller.cron === "17 */4 * * *" &&
      (!scoped || sources.includes("jobicy"))
    )
      await scheduledSync(env.DB, controller.scheduledTime, scoped);
    else if (controller.cron === approvalCron.itjobs) {
      const adapter = approvedAdapter("itjobs", env);
      if (adapter && (!scoped || sources.includes("itjobs")))
        await syncSource(env.DB, adapter);
    }
    await env.DB.prepare(publishCatalogStatisticsSql).run();
  },
} satisfies ExportedHandler<Bindings>;
