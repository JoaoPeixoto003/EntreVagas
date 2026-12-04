import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { bootstrapSnapshotSql } from "./okemprego-bootstrap";
import { publishCatalogStatisticsSql } from "../apps/worker/src/repositories/catalog-statistics";
import {
  canonicalKey,
  comparableJobKey,
  stableId,
} from "../apps/worker/src/deduplication/identity";
import {
  okempregoDump,
  parseOkEmpregoSnapshot,
} from "../apps/worker/src/sources/adapters/okemprego";

const root = fileURLToPath(new URL("../", import.meta.url));
const worker = join(root, "apps/worker");
const production = process.argv.includes("--production");
const prepareOnly = process.argv.includes("--prepare");
const prepareStaged = process.argv.includes("--prepare-staged");
const productionConfig = "wrangler.production.local.json";
const command = [
  "d1",
  "execute",
  "DB",
  ...(production ? ["--remote", "--config", productionConfig] : ["--local"]),
];

function verifyTarget() {
  if (!production) return;
  if (
    prepareOnly ||
    prepareStaged ||
    process.env.ENTREVAGAS_ALLOW_REMOTE_SYNC !== "yes" ||
    !process.env.CLOUDFLARE_API_TOKEN ||
    !process.env.CLOUDFLARE_ACCOUNT_ID ||
    !process.env.ENTREVAGAS_PRODUCTION_D1_ID
  )
    throw new Error(
      "Sincronização remota exige configuração explícita e credenciais D1 dedicadas.",
    );
  const config = JSON.parse(
    readFileSync(join(worker, productionConfig), "utf8"),
  );
  const binding = config.d1_databases?.find(
    (item: { binding?: string }) => item.binding === "DB",
  );
  if (
    config.name !== "entrevagas-catalog-production" ||
    binding?.database_name !== "entrevagas-catalog-production" ||
    binding?.database_id !== process.env.ENTREVAGAS_PRODUCTION_D1_ID
  )
    throw new Error(
      "A configuração não identifica a base de produção autorizada.",
    );
}
const received = new Date().toISOString();
function execute(option: string, value: string) {
  return execFileSync(
    "npm",
    ["exec", "--", "wrangler", ...command, option, value, "--json", "--yes"],
    {
      cwd: worker,
      maxBuffer: 8 * 1024 * 1024,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
}
function sql(value: string) {
  return "'" + value.replaceAll("'", "''") + "'";
}

function readPublished() {
  const output: unknown = JSON.parse(
    execute(
      "--command",
      "SELECT generated_at, snapshot_digest, (SELECT expected FROM okemprego_publish WHERE generated_at=source_sync_state.generated_at) AS expected, (SELECT count(*) FROM job_sources WHERE source_id='okemprego' AND status='ACTIVE') AS active FROM source_sync_state WHERE source_id='okemprego'",
    ),
  );
  if (
    !Array.isArray(output) ||
    output[0]?.success !== true ||
    !Array.isArray(output[0]?.results)
  )
    throw new Error("O D1 não devolveu um resultado de verificação válido.");
  return output[0].results[0] as
    | {
        generated_at: string;
        snapshot_digest: string;
        active: number;
        expected: number;
      }
    | undefined;
}

async function run() {
  const gz = execFileSync(
    "curl",
    [
      "--fail",
      "--silent",
      "--show-error",
      "--max-time",
      "75",
      "--proto",
      "=https",
      "--max-filesize",
      "33554432",
      "--header",
      "Accept: application/gzip",
      okempregoDump,
    ],
    { maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] },
  );
  const dump = gunzipSync(gz, { maxOutputLength: 192 * 1024 * 1024 });
  const data = parseOkEmpregoSnapshot(
    JSON.parse(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(dump),
    ),
  );
  if (Date.parse(data.generatedAt) > Date.parse(received) + 60_000)
    throw new Error("Data futura no snapshot");
  const counts = {
    received: data.count,
    unique: data.jobs.length,
    gzipBytes: gz.length,
    expandedBytes: dump.length,
  };
  const digest = createHash("sha256").update(dump).digest("hex");
  if (!prepareOnly && !prepareStaged) {
    const current = readPublished();
    if (current?.generated_at && current.generated_at > data.generatedAt)
      throw new Error("Snapshot anterior ao que está publicado");
    if (current?.generated_at === data.generatedAt) {
      if (
        current.snapshot_digest !== digest ||
        current.expected !== data.jobs.length ||
        current.active > current.expected
      )
        throw new Error(
          "O snapshot publicado não coincide com o digest ou a contagem esperada.",
        );
      execute(
        "--command",
        `UPDATE source_sync_state SET last_attempt_at=${sql(received)}, last_successful_at=${sql(received)},
          state='success', error=NULL, counts=json_object('fetched',${data.count},'eligible',${current.active},
          'inserted',0,'duplicates',${data.count - data.jobs.length},'rejected',0)
        WHERE source_id='okemprego' AND snapshot_digest=${sql(digest)} AND last_attempt_at<=${sql(received)}`,
      );
      console.log(
        JSON.stringify({
          state: "unchanged",
          generatedAt: data.generatedAt,
          ...counts,
        }),
      );
      return;
    }
  }

  const token = randomUUID();
  const statements: string[] = [];
  let batch: string[] = [];
  let batchSize = 2;
  const flush = () => {
    if (!batch.length) return;
    const payload = sql("[" + batch.join(",") + "]");
    statements.push(
      `INSERT INTO okemprego_stage VALUES (${sql(token)},${statements.length},${payload},${sql(received)});`,
    );
    batch = [];
    batchSize = 2;
  };
  for (const { content, reference } of data.jobs) {
    const row = JSON.stringify([
      stableId(reference),
      reference.externalId,
      canonicalKey(reference.url),
      JSON.stringify(content),
      comparableJobKey(content),
    ]);
    const bytes = Buffer.byteLength(sql(row));
    if (batchSize + bytes > 65_000) flush();
    batch.push(row);
    batchSize += bytes + 1;
  }
  flush();
  const stageCount = statements.length;
  statements.push(
    `INSERT INTO okemprego_publish VALUES (${sql(token)},${sql(data.generatedAt)},${sql(received)},${sql(digest)},${data.count},${data.jobs.length});`,
    publishCatalogStatisticsSql + ";",
  );
  if (prepareStaged) {
    const directory =
      process.argv[process.argv.indexOf("--prepare-staged") + 1];
    if (!directory || directory.startsWith("-") || prepareOnly)
      throw new Error("Indica um diretório novo após --prepare-staged");
    mkdirSync(directory, { mode: 0o700 });
    const save = (name: string, lines: string[]) =>
      writeFileSync(join(directory, name), lines.join("\n") + "\n", {
        flag: "wx",
        mode: 0o600,
      });
    const staging = statements.slice(0, stageCount);
    for (let offset = 0; offset < staging.length; offset += 10) {
      const part = String(offset / 10 + 1).padStart(3, "0");
      save(
        `stage-${part}.sql`,
        staging
          .slice(offset, offset + 10)
          .map((line) =>
            line.replace(
              "INSERT INTO okemprego_stage",
              "INSERT OR IGNORE INTO okemprego_stage",
            ),
          ),
      );
      save(`bootstrap-${part}.sql`, [
        bootstrapSnapshotSql(token, data.generatedAt, offset, offset + 10),
      ]);
    }
    save("publish.sql", statements.slice(stageCount));
    save("manifest.json", [
      JSON.stringify(
        {
          token,
          digest,
          generatedAt: data.generatedAt,
          parts: Math.ceil(stageCount / 10),
          ...counts,
        },
        null,
        2,
      ),
    ]);
    console.log(JSON.stringify({ state: "prepared", ...counts }));
    return;
  }
  if (prepareOnly) {
    const index = process.argv.indexOf("--prepare");
    const file = process.argv[index + 1];
    if (!file || file.startsWith("-"))
      throw new Error("Indica o ficheiro SQL após --prepare");
    writeFileSync(file, statements.join("\n"), { flag: "wx" });
    console.log(
      JSON.stringify({
        state: "prepared",
        generatedAt: data.generatedAt,
        ...counts,
      }),
    );
    return;
  }
  mkdirSync(join(root, "artifacts"), { recursive: true });
  const temp = mkdtempSync(join(root, "artifacts/okemprego-"));
  try {
    const file = join(temp, "snapshot.sql");
    writeFileSync(file, statements.join("\n"));
    execute("--file", file);
    const published = readPublished();
    if (
      published?.generated_at !== data.generatedAt ||
      published.snapshot_digest !== digest ||
      published.expected !== data.jobs.length ||
      published.active > published.expected
    )
      throw new Error(
        "O resultado publicado no D1 não corresponde ao snapshot validado.",
      );
    console.log(
      JSON.stringify({
        state: "success",
        generatedAt: data.generatedAt,
        ...counts,
      }),
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
let verifiedTarget = false;
try {
  verifyTarget();
  verifiedTarget = true;
  await run();
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : "Falha na sincronização do OkEmprego",
  );
  if (verifiedTarget && !prepareOnly && !prepareStaged) {
    try {
      execute(
        "--command",
        `INSERT INTO source_sync_state (source_id,last_attempt_at,state,error)
        VALUES ('okemprego',${sql(received)},'failed','Falha de descarga, validação ou publicação')
        ON CONFLICT(source_id) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,state='failed',error=excluded.error
        WHERE source_sync_state.last_attempt_at IS NULL OR source_sync_state.last_attempt_at<=excluded.last_attempt_at`,
      );
    } catch {
      /* The original error is retained when D1 is unavailable. */
    }
  }
  process.exitCode = 1;
}
