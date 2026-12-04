import {
  cp,
  mkdir,
  mkdtemp,
  copyFile,
  writeFile,
  readFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const parent = join(root, "artifacts/release-controlled");
const remote = process.argv.includes("--configure-remote");
const publication = process.argv.includes("--publication");
const databaseId = remote
  ? process.env.ENTREVAGAS_CONTROL_D1_ID
  : "00000000-0000-4000-8000-000000000221";
const namespace = remote
  ? process.env.ENTREVAGAS_CONTROL_RATE_NAMESPACE
  : "790221";
const issuer = process.env.ENTREVAGAS_ACCESS_ISSUER ?? "";
const audience = process.env.ENTREVAGAS_ACCESS_AUD ?? "";
const email = process.env.ENTREVAGAS_ACCESS_EMAIL ?? "";
const jwksFile = process.env.ENTREVAGAS_ACCESS_JWKS_FILE ?? "";
const keyset =
  remote && jwksFile
    ? JSON.parse(await readFile(resolve(jwksFile), "utf8"))
    : null;
const previewVars = remote
  ? {
      ACCESS_ISSUER: issuer,
      ACCESS_AUD: audience,
      ACCESS_EMAIL: email,
      ACCESS_JWKS: JSON.stringify({ keys: keyset?.keys }),
    }
  : {};
if (
  !databaseId ||
  !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId) ||
  !namespace ||
  !/^[1-9]\d{0,8}$/.test(namespace)
)
  throw new Error("Indica o UUID e namespace dedicados ao ensaio.");
if (
  remote &&
  (databaseId.startsWith("00000000-") ||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
    !/^[a-f0-9]{64}$/i.test(audience) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !Array.isArray(keyset?.keys) ||
    !keyset.keys.length ||
    keyset.keys.length > 10 ||
    keyset.keys.some(
      (key) => key.kty !== "RSA" || !key.kid || !key.n || !key.e || "d" in key,
    ) ||
    previewVars.ACCESS_JWKS.length > 5000)
)
  throw new Error("A configuração de Access não é válida.");

const dist = join(root, "apps/web/dist");
const headers = await readFile(join(dist, "_headers"), "utf8");
if (!headers.includes("connect-src 'self';"))
  throw new Error("Compila o frontend com API da mesma origem.");
await mkdir(parent, { recursive: true });
const directory = await mkdtemp(join(parent, remote ? "approved-" : "dry-"));
const site = join(directory, "site");
await cp(dist, site, { recursive: true });
await copyFile(
  join(root, "deploy/controlled/pages-gateway.mjs"),
  join(site, "_worker.js"),
);
await writeFile(
  join(site, "_routes.json"),
  JSON.stringify({ version: 1, include: ["/*"], exclude: [] }),
);
const worker = "entrevagas-rc1-control-catalog";
const config = {
  name: worker,
  main: join(root, "deploy/controlled/catalog-worker.mjs"),
  compatibility_date: "2026-11-30",
  workers_dev: false,
  preview_urls: false,
  observability: { enabled: false },
  vars: {
    BONS_ENABLED: "false",
    PUBLIC_CATALOG_CACHE: "false",
    ...(publication && {
      PUBLICATION_PERIMETER: "true",
      PUBLIC_OKEMPREGO_APPROVAL: "synthetic-pilot",
      PUBLIC_WEB_ORIGIN: "https://controlled.entrevagas-rc1-control.pages.dev",
    }),
  },
  triggers: { crons: [] },
  d1_databases: [
    {
      binding: "DB",
      database_name: "entrevagas-rc1-control",
      database_id: databaseId,
      migrations_dir: join(root, "apps/worker/migrations"),
    },
  ],
  ratelimits: [
    {
      name: "CATALOG_RATE_LIMIT",
      namespace_id: namespace,
      simple: { limit: publication ? 60 : 150, period: 60 },
    },
  ],
};
const pages = {
  name: "entrevagas-rc1-control",
  pages_build_output_dir: "./site",
  compatibility_date: config.compatibility_date,
  env: {
    preview: {
      services: [{ binding: "CATALOG", service: worker }],
      vars: previewVars,
    },
  },
};
await writeFile(
  join(directory, "worker.json"),
  JSON.stringify(config, null, 2),
);
await writeFile(
  join(directory, "wrangler.json"),
  JSON.stringify(pages, null, 2),
);
console.log(directory);
