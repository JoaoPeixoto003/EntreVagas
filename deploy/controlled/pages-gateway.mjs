import { createLocalJWKSet, jwtVerify } from "jose";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "X-Robots-Tag": "noindex, nofollow",
  "Strict-Transport-Security": "max-age=31536000",
};

const deny = () =>
  new Response("Acesso restrito", { status: 403, headers: privateHeaders });

async function permitted(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (
    !token ||
    token.length > 8192 ||
    !env.ACCESS_AUD ||
    !env.ACCESS_JWKS ||
    !env.ACCESS_EMAIL ||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(
      env.ACCESS_ISSUER ?? "",
    )
  )
    return false;
  try {
    const { payload } = await jwtVerify(
      token,
      createLocalJWKSet(JSON.parse(env.ACCESS_JWKS)),
      {
        issuer: env.ACCESS_ISSUER,
        audience: env.ACCESS_AUD,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "iat", "sub", "email"],
      },
    );
    return (
      typeof payload.email === "string" &&
      payload.email.toLowerCase() === env.ACCESS_EMAIL.trim().toLowerCase()
    );
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    if (!(await permitted(request, env))) return deny();
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, {
        status: 405,
        headers: { ...privateHeaders, Allow: "GET, HEAD" },
      });
    const url = new URL(request.url);
    if (url.pathname === "/__scheduled" || url.pathname === "/_worker.js")
      return new Response(null, { status: 404, headers: privateHeaders });
    let response;
    if (url.pathname.startsWith("/api/")) {
      if (!env.CATALOG)
        return new Response(null, { status: 503, headers: privateHeaders });
      const address = request.headers.get("CF-Connecting-IP");
      response = await env.CATALOG.fetch(
        new Request(url, {
          method: request.method,
          headers: address ? { "CF-Connecting-IP": address } : {},
        }),
      );
    } else {
      response = await env.ASSETS.fetch(
        new Request(url, { method: request.method }),
      );
    }
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(privateHeaders))
      headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  },
};
