import { test } from "node:test";
import assert from "node:assert/strict";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import gateway from "./pages-gateway.mjs";

const { privateKey, publicKey } = await generateKeyPair("RS256", {
  extractable: true,
});
const options = {
  ACCESS_ISSUER: "https://example.cloudflareaccess.com",
  ACCESS_AUD: "fixture-audience",
  ACCESS_EMAIL: "tester@example.invalid",
  ACCESS_JWKS: JSON.stringify({
    keys: [{ ...(await exportJWK(publicKey)), kid: "fixture", alg: "RS256" }],
  }),
};
function sign({
  email = options.ACCESS_EMAIL,
  aud = options.ACCESS_AUD,
  expires = "1h",
} = {}) {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "RS256", kid: "fixture" })
    .setIssuer(options.ACCESS_ISSUER)
    .setAudience(aud)
    .setIssuedAt()
    .setSubject("test")
    .setExpirationTime(expires)
    .sign(privateKey);
}

test("denies anonymous and invalid access to both pages and the API", async () => {
  const valid = await sign();
  const tampered = valid.split(".");
  tampered[2] = tampered[2].replace(/^./, (c) => (c === "A" ? "B" : "A"));
  for (const token of [
    "",
    tampered.join("."),
    await sign({ aud: "another-app" }),
    await sign({ email: "outsider@example.invalid" }),
    await sign({ expires: 1 }),
  ]) {
    for (const url of [
      "/",
      "/assets/index.js",
      "/termos",
      "/api/jobs?view=compact",
      "/api/health",
    ]) {
      const response = await gateway.fetch(
        new Request("https://control.example.invalid" + url, {
          headers: { "Cf-Access-Jwt-Assertion": token },
        }),
        options,
      );
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    }
  }
  assert.equal(
    (await gateway.fetch(new Request("https://control.example.invalid/"), {}))
      .status,
    403,
  );
});

test("serves authenticated assets and proxies read-only API calls without personal headers", async () => {
  const assertion = await sign();
  const headers = {
    "Cf-Access-Jwt-Assertion": assertion,
    Cookie: "session=private",
    Authorization: "Bearer private",
  };
  let catalogCalls = 0;
  let assetCalls = 0;
  const env = {
    ...options,
    CATALOG: {
      fetch: async (request) => {
        catalogCalls++;
        assert.equal(request.headers.get("Cookie"), null);
        assert.equal(request.headers.get("Cf-Access-Jwt-Assertion"), null);
        assert.equal(request.headers.get("Authorization"), null);
        assert.match(request.url, /\/api\/jobs\?/);
        return Response.json(
          { jobs: [] },
          { headers: { "Cache-Control": "public, max-age=60" } },
        );
      },
    },
    ASSETS: {
      fetch: async (request) => {
        assetCalls++;
        assert.equal(request.headers.get("Cookie"), null);
        return new Response("app");
      },
    },
  };
  const make = (path, method = "GET") =>
    new Request("https://control.example.invalid" + path, { method, headers });
  const response = await gateway.fetch(make("/api/jobs?view=compact"), env);
  assert.deepEqual(await response.json(), { jobs: [] });
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(await (await gateway.fetch(make("/termos"), env)).text(), "app");
  assert.equal(
    (await gateway.fetch(make("/api/jobs", "POST"), env)).status,
    405,
  );
  assert.equal((await gateway.fetch(make("/__scheduled"), env)).status, 404);
  assert.equal(catalogCalls, 1);
  assert.equal(assetCalls, 1);
});
