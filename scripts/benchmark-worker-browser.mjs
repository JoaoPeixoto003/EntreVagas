// Cola na consola do preview autenticado só durante uma janela autorizada.
// Cada execução mede uma rota. Copia apenas o JSON impresso.
await (async function benchmarkWorker(
  route = "compact-first",
  repetitions = 100,
  cursor = null,
) {
  const { location, performance, setTimeout } = globalThis;
  if (location.origin !== "https://controlled.entrevagas-rc1-control.pages.dev")
    throw Error("Abre o alias protegido do piloto.");
  const paths = {
    health: "/api/health",
    "compact-first": "/api/jobs?view=compact&limit=200",
    "compact-next":
      "/api/jobs?view=compact&limit=500&cursor=" +
      encodeURIComponent(cursor ?? ""),
    "index-first": "/api/jobs?view=index&limit=500",
    detail: "/api/jobs/benchmark--1",
    catalog: "/api/catalog",
  };
  if (
    !Object.hasOwn(paths, route) ||
    !Number.isInteger(repetitions) ||
    repetitions < 1 ||
    repetitions > (route === "catalog" ? 5 : 100) ||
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
      if (
        ((route.startsWith("compact") || route === "index-first") &&
          (!Array.isArray(data.jobs) ||
            data.jobs.length !== (route === "compact-first" ? 200 : 500) ||
            !data.jobs.every(synthetic))) ||
        (route === "detail" && (data.id !== "benchmark--1" || !synthetic(data)))
      ) {
        reason = { status: response.status, catalog: "unexpected" };
        break;
      }
      nextCursor = data.nextCursor ?? null;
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
  console.log(
    JSON.stringify({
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
    }),
  );
})();
