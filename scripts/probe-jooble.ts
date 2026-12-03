import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { canonicalKey } from "../apps/worker/src/deduplication/identity";
import { createJoobleAdapter } from "../apps/worker/src/sources/adapters/jooble";
import { SourceError } from "../apps/worker/src/sources/http";

const dailyBudget = 4;
const stateDirectory = new URL(
  "../artifacts/source-integration/jooble/",
  import.meta.url,
);

async function reserveRequest() {
  await mkdir(stateDirectory, { recursive: true, mode: 0o700 });
  const date = new Date().toISOString().slice(0, 10);
  for (let slot = 1; slot <= dailyBudget; slot++) {
    try {
      await writeFile(new URL(`${date}-${slot}`, stateDirectory), "", {
        flag: "wx",
        mode: 0o600,
      });
      return slot;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  return null;
}

async function probe() {
  const localSecrets = new URL("../apps/worker/.dev.vars", import.meta.url);
  const apiKey = (
    process.env.JOOBLE_API_KEY ??
    parseEnv(await readFile(localSecrets, "utf8").catch(() => ""))
      .JOOBLE_API_KEY
  )?.trim();
  if (!apiKey) {
    console.error(
      "Configura JOOBLE_API_KEY no ficheiro local apps/worker/.dev.vars.",
    );
    process.exitCode = 1;
    return;
  }
  const adapter = createJoobleAdapter(apiKey);
  const ids = new Set<string>();
  const links = new Set<string>();
  let unique = 0;
  let cursor: string | null = null;
  let feed = adapter.feeds[0];
  for (let request = 1; request <= 2; request++) {
    const slot = await reserveRequest();
    if (slot === null) {
      console.log("Orçamento local Jooble esgotado até à meia-noite UTC.");
      return;
    }
    const page = await adapter.fetchPage(feed, cursor);
    for (const { reference } of page.jobs) {
      const link = canonicalKey(reference.url);
      if (!ids.has(reference.externalId) && !links.has(link)) unique++;
      ids.add(reference.externalId);
      links.add(link);
    }
    console.log(
      JSON.stringify({
        request,
        slot,
        fetched: page.fetched,
        eligible: page.jobs.length,
        outsideScope: page.fetched - page.jobs.length - page.rejected,
        rejected: page.rejected,
        unique,
        hasNextPage: !!page.nextCursor,
      }),
    );
    cursor = page.nextCursor;
    if (!cursor) feed = adapter.feeds[1];
  }
}

await probe().catch((error: unknown) => {
  // Avoid printing validation issues, raw responses or secret-bearing request URLs.
  console.error(
    error instanceof SourceError
      ? `Ensaio Jooble interrompido. ${error.message}`
      : "Ensaio Jooble interrompido. A resposta ou o estado local é inválido.",
  );
  process.exitCode = 1;
});
