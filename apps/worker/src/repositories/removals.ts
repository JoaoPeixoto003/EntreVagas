export async function removedIds(db: D1Database) {
  const { results } = await db
    .prepare("SELECT job_id FROM catalog_removals ORDER BY job_id")
    .all<{ job_id: string }>();
  return results.map(({ job_id }) => job_id);
}
