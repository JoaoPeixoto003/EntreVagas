import { URL } from "node:url";
import { readFile, writeFile } from "node:fs/promises";

const database = process.env.ENTREVAGAS_PRODUCTION_D1_ID;
const namespace = process.env.ENTREVAGAS_RATE_LIMIT_NAMESPACE;
const frontend =
  process.env.ENTREVAGAS_PUBLIC_WEB_ORIGIN ?? "https://entrevagas.app";
const input = new URL(
  "../apps/worker/wrangler.production.template.json",
  import.meta.url,
);
const output = new URL(
  "../apps/worker/wrangler.production.local.json",
  import.meta.url,
);

if (
  !database ||
  !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(database) ||
  /^00000000-0000-0000-0000-00000000000[01]$/.test(database)
)
  throw new Error(
    "Define ENTREVAGAS_PRODUCTION_D1_ID com o UUID real da base de produção.",
  );
if (!namespace || !/^[1-9]\d{0,8}$/.test(namespace))
  throw new Error(
    "ENTREVAGAS_RATE_LIMIT_NAMESPACE deve ser um identificador numérico único na conta.",
  );

const origin = new URL(frontend);
if (origin.origin !== frontend || origin.protocol !== "https:" || origin.port)
  throw new Error(
    "ENTREVAGAS_PUBLIC_WEB_ORIGIN deve ser a origem HTTPS exata.",
  );
const config = JSON.parse(await readFile(input, "utf8"));
config.vars.PUBLIC_WEB_ORIGIN = origin.origin;
config.d1_databases = [
  {
    binding: "DB",
    database_name: "entrevagas-catalog-production",
    database_id: database,
    migrations_dir: "migrations",
  },
];
config.ratelimits = [
  {
    name: "CATALOG_RATE_LIMIT",
    namespace_id: namespace,
    simple: { limit: 60, period: 60 },
  },
];

await writeFile(output, JSON.stringify(config, null, 2) + "\n", {
  flag: "wx",
  mode: 0o600,
});
console.log(
  "Configuração local de produção criada em apps/worker/wrangler.production.local.json.",
);
