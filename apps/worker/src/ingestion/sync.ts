import { approvedAdapter } from "../sources/approved";
import type { ApprovalBindings } from "../sources/approved";
import type { Counts, Source } from "@entrevagas/shared";
import {
  persistPage,
  persistVerification,
  verificationIds,
} from "../repositories/catalog";
import { readSourceCounts } from "../repositories/catalog-statistics";
import { SourceError } from "../sources/http";
import type { JobSourceAdapter } from "../sources/contracts";
import { jobicy, publicationJobicy } from "../sources/adapters/jobicy";
import { sourceRegistry } from "../sources/registry";
import type { BonsSnapshot } from "./bons-cache";

export const activeSources = [jobicy];
const hour = 3_600_000;
type SyncState = {
  last_attempt_at: string | null;
  last_successful_at: string | null;
  next_attempt_at: string | null;
  feed_index: number;
  cursor: string | null;
  cursor_at: string | null;
  state: Source["state"];
  counts: string | null;
  generated_at: string | null;
};

export async function getSources(
  db: D1Database,
  bons?: BonsSnapshot,
  bonsEnabled = true,
  approvals: ApprovalBindings = {},
): Promise<Source[]> {
  const [{ results }, counts] = await Promise.all([
    db
      .prepare("SELECT * FROM source_sync_state")
      .all<SyncState & { source_id: string }>(),
    readSourceCounts(db, new Date().toISOString()),
  ]);
  const bySource = new Map(results.map((row) => [row.source_id, row]));
  return sourceRegistry.map((metadata) => {
    if (metadata.id === "bonsempregos") {
      const attempt = bons?.attempt;
      return {
        ...metadata,
        status: !bonsEnabled
          ? "DISABLED"
          : bons?.expiresAt
            ? "ACTIVE"
            : attempt?.error
              ? "ERROR"
              : "PENDING_TECHNICAL_VERIFICATION",
        state: attempt
          ? attempt.error
            ? "failed"
            : attempt.counts?.rejected
              ? "partial"
              : "success"
          : "never",
        lastSuccessfulAt: attempt?.lastSuccess ?? null,
        lastAttemptAt: attempt?.at ?? null,
        nextAttemptAt: attempt ? new Date(attempt.nextAt).toISOString() : null,
        active: bons?.jobs.length ?? 0,
        cacheExpiresAt: bons?.expiresAt ?? null,
        counts: attempt?.counts ?? null,
      };
    }
    const configured =
      metadata.id === "itjobs"
        ? approvedAdapter(metadata.id, approvals)
        : undefined;
    const row = bySource.get(metadata.id);
    const freshness =
      metadata.id === "okemprego" ? row?.generated_at : row?.last_successful_at;
    const stale =
      freshness &&
      Date.now() - Date.parse(freshness) >
        (configured
          ? 3 * configured.minimumIntervalMs
          : (metadata.id === "okemprego" ? 24 : 12) * hour);
    return {
      ...metadata,
      ownerAction: configured ? undefined : metadata.ownerAction,
      status:
        metadata.status === "ACTIVE" || configured
          ? row?.last_successful_at
            ? stale
              ? "STALE"
              : "ACTIVE"
            : row?.state === "failed"
              ? "ERROR"
              : "PENDING_TECHNICAL_VERIFICATION"
          : metadata.status,
      active: counts.get(metadata.id) ?? 0,
      lastSuccessfulAt: row?.last_successful_at ?? null,
      lastAttemptAt: row?.last_attempt_at ?? null,
      nextAttemptAt: row?.next_attempt_at ?? null,
      generatedAt: row?.generated_at ?? null,
      state: row?.state ?? "never",
      counts: row?.counts ? (JSON.parse(row.counts) as Counts) : null,
    };
  });
}

export async function syncSource(
  db: D1Database,
  adapter: JobSourceAdapter,
  timestamp = Date.now(),
) {
  if (adapter.compliance !== "APPROVED_FOR_USE")
    return { state: "blocked" as const };
  const id = adapter.metadata.id;
  const now = new Date(timestamp).toISOString();
  const token = crypto.randomUUID();
  const nextDefault = timestamp + adapter.minimumIntervalMs;
  const lease = await db
    .prepare(
      `
    INSERT INTO source_sync_state (source_id, last_attempt_at, next_attempt_at, run_token, state)
    VALUES (?, ?, ?, ?, 'running')
    ON CONFLICT(source_id) DO UPDATE SET last_attempt_at = excluded.last_attempt_at,
      next_attempt_at = excluded.next_attempt_at, run_token = excluded.run_token, state = 'running'
    WHERE source_sync_state.next_attempt_at IS NULL OR source_sync_state.next_attempt_at <= excluded.last_attempt_at
    RETURNING feed_index, cursor, cursor_at
  `,
    )
    .bind(id, now, new Date(nextDefault).toISOString(), token)
    .first<Pick<SyncState, "feed_index" | "cursor" | "cursor_at">>();
  if (!lease) return { state: "skipped" as const };

  let feedIndex = lease.feed_index % adapter.feeds.length;
  let cursor = lease.cursor;
  let cursorAt = lease.cursor_at;
  if (
    cursorAt &&
    Date.parse(cursorAt) + Math.max(23 * hour, 2 * adapter.minimumIntervalMs) <=
      timestamp
  ) {
    cursor = null;
    cursorAt = null;
  }
  let counts: Counts | null = null;
  let error: string | null = null;
  let nextAttempt = nextDefault;
  let state: "success" | "partial" | "failed" = "success";

  try {
    const page = await adapter.fetchPage(adapter.feeds[feedIndex], cursor);
    counts = await persistPage(db, page, now);
    cursorAt = page.nextCursor ? now : null;
    cursor = page.nextCursor;
    if (!cursor) feedIndex = (feedIndex + 1) % adapter.feeds.length;
    if (counts.rejected) {
      state = "partial";
      error = "Alguns anúncios não passaram a validação";
    }
    if (adapter.verify) {
      const ids = await verificationIds(
        db,
        id,
        new Date(timestamp - 24 * hour).toISOString(),
        adapter.verificationLimit,
      );
      if (ids.length)
        await persistVerification(db, id, ids, await adapter.verify(ids), now);
    }
  } catch (failure) {
    state = counts ? "partial" : "failed";
    error =
      failure instanceof SourceError
        ? failure.message
        : "Resposta ou persistência inválida";
    if (failure instanceof SourceError) {
      if (failure.status === 400 && cursor && !counts) {
        cursor = null;
        cursorAt = null;
      }
      if (failure.retryAt && Number.isFinite(failure.retryAt)) {
        nextAttempt = Math.max(nextDefault, Math.min(failure.retryAt, 8.64e15));
      }
    }
  }

  await db.batch([
    db
      .prepare(
        `UPDATE source_sync_state SET state = ?, counts = ?, error = ?, next_attempt_at = ?,
      last_successful_at = CASE WHEN ? = 'success' THEN ? ELSE last_successful_at END,
      feed_index = ?, cursor = ?, cursor_at = ? WHERE source_id = ? AND run_token = ?`,
      )
      .bind(
        state,
        counts ? JSON.stringify(counts) : null,
        error,
        new Date(nextAttempt).toISOString(),
        state,
        now,
        feedIndex,
        cursor,
        cursorAt,
        id,
        token,
      ),
    db
      .prepare(
        `INSERT INTO sync_runs (run_token, source_id, started_at, finished_at, result)
      VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(
        token,
        id,
        now,
        new Date().toISOString(),
        JSON.stringify({ state, counts, error }),
      ),
    db
      .prepare(
        `DELETE FROM sync_runs WHERE run_token IN (
      SELECT run_token FROM sync_runs WHERE finished_at < ? ORDER BY finished_at LIMIT 10
    )`,
      )
      .bind(new Date(timestamp - 30 * 24 * hour).toISOString()),
  ]);
  const result = { state, counts, error };
  console.info(
    JSON.stringify({ event: "catalog-sync", source: id, ...result }),
  );
  return result;
}

export async function scheduledSync(
  db: D1Database,
  scheduledAt: number,
  publication = false,
) {
  // One source per invocation. Additional adapters get independent checkpoints and intervals.
  const index = Math.floor(scheduledAt / (4 * hour)) % activeSources.length;
  const adapter = activeSources[index];
  await syncSource(
    db,
    publication && adapter === jobicy ? publicationJobicy : adapter,
  );
}
