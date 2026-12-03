const ids = process.argv.slice(2);
if (
  !ids.length ||
  ids.some(
    (id) =>
      !/^(?:bons-[a-f0-9]{64}|vaga-[a-f0-9]{32}|[a-z0-9]+--[a-z0-9-]+)$/.test(
        id,
      ) || id.length > 100,
  )
) {
  throw new Error("Indica um ou mais IDs públicos de catálogo válidos.");
}
for (const id of new Set(ids)) {
  if (id.startsWith("vaga-")) {
    console.log(`INSERT OR IGNORE INTO catalog_removals (job_id, removed_at)
      SELECT job_id, strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM catalog_public_ids WHERE public_id='${id}';`);
    continue;
  }
  console.log(
    `INSERT OR IGNORE INTO catalog_removals (job_id, removed_at) VALUES ('${id}', strftime('%Y-%m-%dT%H:%M:%fZ','now'));`,
  );
}
console.log(
  "UPDATE catalog_statistics SET as_of=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE singleton=1 AND dirty=1;",
);
