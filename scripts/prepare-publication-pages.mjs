import { URL } from "node:url";
import {
  cp,
  mkdir,
  mkdtemp,
  copyFile,
  writeFile,
  readFile,
} from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const parent = join(root, "artifacts/release-controlled");
const dist = join(root, "apps/web/dist");
const headers = await readFile(join(dist, "_headers"), "utf8");
if (!headers.includes("connect-src 'self';"))
  throw new Error("Compila com a API na mesma origem");
await mkdir(parent, { recursive: true });
const dir = await mkdtemp(join(parent, "publication-"));
const site = join(dir, "site");
await cp(dist, site, { recursive: true });
await copyFile(
  join(root, "deploy/publication/pages-gateway.mjs"),
  join(site, "_worker.js"),
);
await writeFile(
  join(site, "_routes.json"),
  JSON.stringify({
    version: 1,
    include: ["/api/*", "/_worker.js", "/__scheduled"],
    exclude: [],
  }),
);
await writeFile(
  join(dir, "wrangler.json"),
  JSON.stringify(
    {
      name: "entrevagas",
      pages_build_output_dir: "./site",
      compatibility_date: "2026-11-30",
      env: {
        production: {
          services: [
            { binding: "CATALOG", service: "entrevagas-catalog-production" },
          ],
        },
      },
    },
    null,
    2,
  ),
);
console.log(dir);
