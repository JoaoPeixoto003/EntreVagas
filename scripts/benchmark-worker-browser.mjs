// Cola na consola do preview autenticado só durante uma janela autorizada.
// A execução mede cinco rotas, até 60 pedidos. Copia apenas o JSON impresso.
async function benchmarkWorker(
  route = "compact-first",
  repetitions = 12,
  cursor = null,
) {
  const { location, performance, setTimeout } = globalThis;
  if (location.origin !== "https://controlled.entrevagas-rc1-control.pages.dev")
    throw Error("Abre o alias protegido do piloto.");
  const paths = {
    "compact-first": "/api/jobs?view=compact&limit=75",
    "compact-legacy": "/api/jobs?view=compact&limit=200",
    "compact-next":
      "/api/jobs?view=compact&limit=150&cursor=" +
      encodeURIComponent(cursor ?? ""),
    catalog: "/api/catalog",
    sources: "/api/sources",
  };
  if (
    !Object.hasOwn(paths, route) ||
    !Number.isInteger(repetitions) ||
    repetitions < 1 ||
    repetitions > 12 ||
    (route === "compact-next" && !cursor)
  )
    throw Error("Rota, amostra ou cursor inválidos.");
  const startedAt = new Date().toISOString();
  const elapsedMs = [];
  let reason = null;
  let nextCursor = null;
  for (let i = 0; i < repetitions; i++) {
    const start = performance.now();
    try {
      const response = await fetch(paths[route], {
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
      });
      const body = await response.text();
      if (!response.ok) {
        reason = { status: response.status, error1102: /\b1102\b/.test(body) };
        break;
      }
      if (response.headers.get("cache-control") !== "private, no-store") {
        reason = { status: response.status, cache: "unexpected" };
        break;
      }
      const data = JSON.parse(body);
      const synthetic = (job) =>
        job.sourceUrl?.startsWith("https://example.invalid/") &&
        (job.id?.startsWith("benchmark--") || job.id === "okemprego--ensaio2");
      const expected = {
        "compact-first": 75,
        "compact-next": 150,
        "compact-legacy": 200,
      }[route];
      if (
        expected !== undefined &&
        (!Array.isArray(data.jobs) ||
          data.jobs.length !== expected ||
          !data.jobs.every(synthetic))
      ) {
        reason = { status: response.status, catalog: "unexpected" };
        break;
      }
      if (
        (route === "catalog" &&
          !(data.active >= 1500 && data.active <= 1502)) ||
        (route === "sources" && !Array.isArray(data.sources))
      ) {
        reason = { status: response.status, catalog: "unexpected" };
        break;
      }
      nextCursor = data.nextCursor ?? null;
      if (route === "compact-first" && !nextCursor) {
        reason = { status: response.status, catalog: "missing_cursor" };
        break;
      }
      elapsedMs.push(performance.now() - start);
    } catch {
      reason = { transport: "request_failed" };
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  const elapsed = elapsedMs.sort((a, b) => a - b);
  const at = (p) =>
    Math.round(elapsed[Math.ceil(elapsed.length * p) - 1] * 1000) / 1000;
  return {
    route,
    startedAt,
    endedAt: new Date().toISOString(),
    successes: elapsed.length,
    ...(elapsed.length && {
      p50: at(0.5),
      p95: at(0.95),
      p99: at(0.99),
      max: at(1),
    }),
    reason,
    nextCursor,
  };
}

const results = [];
let cursor = null;
for (const route of [
  "catalog",
  "compact-first",
  "sources",
  "compact-next",
  "compact-legacy",
]) {
  const { nextCursor, ...phase } = await benchmarkWorker(route, 12, cursor);
  results.push(phase);
  if (phase.reason) break;
  if (route === "compact-first") cursor = nextCursor;
  await new Promise((resolve) => globalThis.setTimeout(resolve, 2400));
}
console.log(JSON.stringify(results));
