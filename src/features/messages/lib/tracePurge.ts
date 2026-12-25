/**
 * When the 90-day trail of deleted, reported or moderated cards is purged.
 * Import-free: the Worker's cron (worker.ts) loads this.
 *
 * Same idea as the moderation alerts' flag: the 5-minute tick reads one KV
 * value and never touches the database unless a purge is actually due — and
 * at most once a day. No traces, no flag, no query.
 */

export const TRACE_RETENTION_DAYS = 90;
export const TRACE_PURGE_FLAG_KEY = "card-traces:purge-due";
const DAY_MS = 24 * 60 * 60 * 1000;

export interface TraceFlagKv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Traces older than this are gone (or about to be). */
export const traceCutoff = (now: Date): Date => new Date(now.getTime() - TRACE_RETENTION_DAYS * DAY_MS);
export const traceExpiry = (deletedAt: Date): Date => new Date(deletedAt.getTime() + TRACE_RETENTION_DAYS * DAY_MS);

const flag = (dueAt: Date) => JSON.stringify({ dueAt: dueAt.toISOString() });

/** A new trace: an existing flag is always due sooner, so only an absent one is set. */
export async function scheduleTracePurge(kv: TraceFlagKv | null, deletedAt: Date): Promise<void> {
  if (!kv) return;
  try {
    if ((await kv.get(TRACE_PURGE_FLAG_KEY)) === null) await kv.put(TRACE_PURGE_FLAG_KEY, flag(traceExpiry(deletedAt)));
  } catch (error) {
    console.error("[card-traces] could not set the purge flag", error instanceof Error ? error.name : "unknown");
  }
}

/** After a purge: the next one when the oldest remaining trace expires, never within a day. */
export async function recordTracePurge(kv: TraceFlagKv | null, oldestRemaining: Date | null, now: Date): Promise<void> {
  if (!kv) return;
  if (!oldestRemaining) return kv.delete(TRACE_PURGE_FLAG_KEY);
  const due = Math.max(traceExpiry(oldestRemaining).getTime(), now.getTime() + DAY_MS);
  await kv.put(TRACE_PURGE_FLAG_KEY, flag(new Date(due)));
}

export async function tracePurgeCronTick(options: {
  kv: TraceFlagKv | null | undefined;
  now: Date;
  invoke: () => Promise<boolean>;
}): Promise<"no-kv" | "no-flag" | "not-due" | "invoked" | "invoke-failed"> {
  const { kv, now, invoke } = options;
  if (!kv) return "no-kv";
  const raw = await kv.get(TRACE_PURGE_FLAG_KEY);
  if (raw === null) return "no-flag";
  let due = NaN;
  try {
    due = Date.parse((JSON.parse(raw) as { dueAt: string }).dueAt);
  } catch {
    // Unreadable: treated as due, the run rewrites it.
  }
  if (due > now.getTime()) return "not-due";
  // Pushed back before the run, so a failing run is retried tomorrow, not every five minutes.
  await kv.put(TRACE_PURGE_FLAG_KEY, flag(new Date(now.getTime() + DAY_MS)));
  try {
    return (await invoke()) ? "invoked" : "invoke-failed";
  } catch {
    return "invoke-failed";
  }
}
