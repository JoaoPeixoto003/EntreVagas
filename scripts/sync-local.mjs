const origin = "http://127.0.0.1:8787";
async function json(path) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(35_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} em ${path}`);
  return response.json();
}

try {
  const before = await json("/api/sources");
  for (const cron of ["17 */4 * * *", "*/30 * * * *"]) {
    const result = await fetch(
      origin + "/__scheduled?cron=" + encodeURIComponent(cron),
      { signal: AbortSignal.timeout(40_000) },
    );
    if (!result.ok)
      throw new Error(`Simulação Wrangler devolveu HTTP ${result.status}`);
  }
  const after = await json("/api/sources");
  const catalog = await json("/api/catalog");
  console.log(JSON.stringify({ sources: after.sources, catalog }, null, 2));
  const attempted = after.sources.some(
    (source) =>
      before.sources.find((previous) => previous.id === source.id)
        ?.lastAttemptAt !== source.lastAttemptAt,
  );
  if (!attempted)
    console.log(
      "Sincronização adiada. Consulta nextAttemptAt para conhecer a próxima janela.",
    );
  if (attempted && after.sources.some((source) => source.state === "failed"))
    process.exitCode = 1;
} catch (error) {
  console.error(
    `Sincronização local indisponível. Confirma que npm run dev está ativo e que as migrações foram aplicadas. ${error.message}`,
  );
  process.exitCode = 1;
}
