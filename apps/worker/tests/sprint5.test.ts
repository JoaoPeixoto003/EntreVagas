import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { api } from "../src/routes/api";
import { canonicalKey, stableId } from "../src/deduplication/identity";
import { normalizeOkEmprego } from "../src/sources/adapters/okemprego";
import { persistPage } from "../src/repositories/catalog";

it("removes an advert and preserves its withdrawal across feeds and snapshot publication", async () => {
  const job = normalizeOkEmprego({
    id: "50185f64-5717-4562-b3fc-2c963f66afa6",
    title: "Anúncio de teste",
    company: "Empresa de teste",
    url: "https://www.okemprego.com/pt/empregos/sprint5-removal",
    country: "PT",
  });
  const id = stableId(job.reference);
  const now = new Date().toISOString();
  const page = { jobs: [job], fetched: 1, rejected: 0, nextCursor: null };
  expect((await persistPage(env.DB, page, now)).inserted).toBe(1);
  await env.DB.prepare("INSERT INTO catalog_removals VALUES (?,?)")
    .bind(id, now)
    .run();
  expect((await api.request(`/api/jobs/${id}`, {}, env)).status).toBe(404);
  const removals = await api.request("/api/removals", {}, env);
  expect(removals.headers.get("Cache-Control")).toBe("no-store");
  expect(await removals.json()).toEqual({ ids: [id] });
  expect((await persistPage(env.DB, page, now)).inserted).toBe(0);
  expect(
    (
      await persistPage(
        env.DB,
        {
          ...page,
          jobs: [
            {
              ...job,
              reference: {
                ...job.reference,
                sourceId: "another-source",
                externalId: "another-id",
              },
            },
          ],
        },
        now,
      )
    ).inserted,
  ).toBe(0);
  const payload = JSON.stringify([
    [
      id,
      job.reference.externalId,
      canonicalKey(job.reference.url),
      JSON.stringify(job.content),
      null,
    ],
  ]);
  const stage = env.DB.prepare(
    "INSERT INTO okemprego_stage VALUES ('rc1',0,?,?)",
  ).bind(payload, now);
  const publish = env.DB.prepare(
    "INSERT INTO okemprego_publish VALUES ('rc1',?,?, 'digest',1,1)",
  ).bind(now, now);
  await env.DB.batch([stage, publish]);
  const { jobs } = await (
    await api.request("/api/jobs?view=index", {}, env)
  ).json<{ jobs: { id: string }[] }>();
  expect(jobs.map((item) => item.id)).not.toContain(id);
  expect(
    await env.DB.prepare("SELECT count(*) AS total FROM jobs WHERE id=?")
      .bind(id)
      .first("total"),
  ).toBe(0);
  expect(
    await env.DB.prepare(
      "SELECT count(*) AS total FROM okemprego_stage WHERE token='rc1'",
    ).first("total"),
  ).toBe(0);
});

it("limits the production browser catalog to the registered origin and keeps health public", async () => {
  const bindings = {
    ...env,
    PUBLIC_WEB_ONLY: "true" as const,
    PUBLIC_WEB_ORIGIN: "https://entrevagas.pages.dev",
    DB: env.DB,
  };
  expect((await api.request("/api/removals", {}, bindings)).status).toBe(403);
  expect(
    (
      await api.request(
        "/api/removals",
        { headers: { Origin: "https://other.invalid" } },
        bindings,
      )
    ).status,
  ).toBe(403);
  const allowed = await api.request(
    "/api/removals",
    { headers: { Origin: bindings.PUBLIC_WEB_ORIGIN } },
    bindings,
  );
  expect(allowed.status).toBe(200);
  expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(
    bindings.PUBLIC_WEB_ORIGIN,
  );
  expect((await api.request("/api/health", {}, bindings)).status).toBe(200);
});
