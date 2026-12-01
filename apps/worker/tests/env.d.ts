import type { D1Migration } from "cloudflare:test";

declare global {
  namespace Cloudflare {
    interface Env {
      BONS_CACHE: DurableObjectNamespace;
      DB: D1Database;
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
