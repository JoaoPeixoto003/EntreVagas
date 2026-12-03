import type { Context } from "hono";

export async function publicCache(
  context: Context,
  enabled: boolean,
  seconds: number,
  load: () => Promise<Response>,
) {
  if (!enabled || context.req.method !== "GET") return load();
  const url = new URL(context.req.url);
  url.searchParams.set("__ev_cache", "rc1");
  url.searchParams.sort();
  const key = new Request(url.href);
  try {
    const cached = await caches.default.match(key);
    if (cached) return context.newResponse(cached.body, cached);
  } catch {
    // An unavailable edge cache must not block a catalog read.
  }
  const response = await load();
  if (response.ok) {
    try {
      const storage = new Response(response.clone().body, response);
      storage.headers.delete("Access-Control-Allow-Origin");
      storage.headers.delete("Vary");
      storage.headers.set("Cache-Control", `public, max-age=${seconds}`);
      context.executionCtx.waitUntil(
        caches.default.put(key, storage).catch(() => undefined),
      );
    } catch {
      // Local and test runtimes can omit the Cloudflare cache context.
    }
  }
  return response;
}
