// Cola na consola do preview autenticado só durante uma janela autorizada.
// Ativa a comparação apenas para o ensaio representativo autorizado.
const comparePageSizes = false;
const coldStart = false;
const coldPageSize = 50;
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
    "compact-first-50": "/api/jobs?view=compact&limit=50",
    search: "/api/jobs?view=compact&limit=75&q=tecnologia",
    "bulk-denied": "/api/jobs?view=index&limit=200",
    temporary: "/api/temporary",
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
  let firstIds = [];
  for (let i = 0; i < repetitions; i++) {
    const start = performance.now();
    try {
      const response = await fetch(paths[route], {
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
      });
      const body = await response.text();
      const expectedStatus = route === "bulk-denied" ? 400 : 200;
      if (response.status !== expectedStatus) {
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
        job.id?.startsWith("vaga-");
      const expected = {
        "compact-first": 75,
        "compact-first-50": 50,
        "compact-next": coldStart ? 128 - coldPageSize : 150,
      }[route];
      if (
        expected !== undefined &&
        (!Array.isArray(data.jobs) ||
          data.jobs.length !== expected ||
          !data.jobs.every(synthetic) ||
          new Set(data.jobs.map(({ id }) => id)).size !== expected ||
          (route === "compact-next" &&
            data.jobs.some(({ id }) => visited.has(id))))
      ) {
        reason = { status: response.status, catalog: "unexpected" };
        break;
      }
      if (
        (route === "catalog" &&
          (!Number.isInteger(data.totals?.active) ||
            !Number.isInteger(data.totals?.domestic) ||
            data.totals.domestic > data.totals.active)) ||
        (route === "search" &&
          (!data.jobs?.length ||
            !data.jobs.every(
              (job) => synthetic(job) && /tecnologia/i.test(job.title),
            ))) ||
        (route === "sources" &&
          (data.sources?.length !== 1 || data.sources[0].id !== "okemprego")) ||
        (route === "temporary" &&
          (data.enabled !== false || data.jobs?.length !== 0)) ||
        (route === "bulk-denied" && data.error !== "INVALID_QUERY")
      ) {
        reason = { status: response.status, catalog: "unexpected" };
        break;
      }
      nextCursor = data.nextCursor ?? null;
      if (route === "compact-first" || route === "compact-first-50")
        firstIds = data.jobs.map(({ id }) => id);
      if (
        (route === "compact-first" || route === "compact-first-50") &&
        !nextCursor
      ) {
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
    firstIds,
  };
}

const results = [];
let cursor = null;
const visited = new Set();
const coldFirst = coldPageSize === 75 ? "compact-first" : "compact-first-50";
const phases = coldStart
  ? [
      [coldFirst, 1],
      ["compact-next", 1],
      ["search", 1],
      [coldFirst, 1],
    ]
  : comparePageSizes
    ? [
        ["compact-first", 12],
        ["compact-first-50", 12],
        ["compact-first", 12],
        ["compact-next", 8],
        ["search", 8],
        ["sources", 6],
        ["bulk-denied", 1],
      ]
    : [
        ["catalog", 9],
        ["compact-first", 9],
        ["sources", 9],
        ["compact-next", 9],
        ["search", 9],
        ["temporary", 9],
        ["bulk-denied", 1],
      ];
for (const [route, repetitions] of phases) {
  const { nextCursor, firstIds, ...phase } = await benchmarkWorker(
    route,
    repetitions,
    cursor,
  );
  results.push(phase);
  if (phase.reason) break;
  if (route === "compact-first" || route === "compact-first-50") {
    cursor = nextCursor;
    for (const id of firstIds) visited.add(id);
  }
  await new Promise((resolve) => globalThis.setTimeout(resolve, 2400));
}
console.log(JSON.stringify(results));
