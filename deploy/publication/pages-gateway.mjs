const apiPath =
  /^\/api\/(?:health|sources|catalog|removals|temporary|jobs(?:\/[a-z0-9][a-z0-9-]{0,99})?)$/;

export default {
  async fetch(request, env) {
    const url = new globalThis.URL(request.url);
    if (!["GET", "HEAD"].includes(request.method))
      return new globalThis.Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" },
      });
    if (url.pathname === "/_worker.js" || url.pathname === "/__scheduled")
      return new globalThis.Response(null, { status: 404 });
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (!apiPath.test(url.pathname))
      return new globalThis.Response(null, { status: 404 });
    // The address is supplied by Cloudflare. Do not forward cookies, user headers or bodies.
    const ip = request.headers.get("CF-Connecting-IP");
    if (!env.CATALOG || !ip)
      return new globalThis.Response(null, {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    return env.CATALOG.fetch(
      new globalThis.Request(url, {
        method: request.method,
        headers: { "CF-Connecting-IP": ip },
      }),
    );
  },
};
