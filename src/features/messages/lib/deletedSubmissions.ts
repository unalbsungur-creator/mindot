import type { CacheKv } from "@/lib/kvCache";

/**
 * The submission rate limit counts the author's recent cards in the database,
 * so deleting a just-submitted card would free a slot. This keeps the deleted
 * ones' submission times in Workers KV (only for the length of the window)
 * so they still count. Best effort, like the anonymous report limits: without
 * KV (next dev, tests) only the database count applies.
 */

type Kv = Pick<CacheKv, "get" | "put">;

const key = (userId: string) => `submit-deleted:${userId}`;

async function recentTimes(kv: Kv, userId: string, windowMinutes: number, now: Date): Promise<number[]> {
  const raw = await kv.get(key(userId));
  const times: unknown = raw ? JSON.parse(raw) : [];
  const since = now.getTime() - windowMinutes * 60_000;
  return Array.isArray(times) ? times.filter((time): time is number => typeof time === "number" && time >= since) : [];
}

export async function recordDeletedSubmission(
  kv: Kv | null,
  userId: string,
  submittedAt: Date,
  windowMinutes: number,
  now: Date = new Date()
): Promise<void> {
  if (!kv || submittedAt.getTime() < now.getTime() - windowMinutes * 60_000) return;
  try {
    const times = await recentTimes(kv, userId, windowMinutes, now);
    await kv.put(key(userId), JSON.stringify([...times, submittedAt.getTime()]), { expirationTtl: windowMinutes * 60 });
  } catch (error) {
    console.error("[card-delete] rate limit record failed", error instanceof Error ? error.name : "unknown");
  }
}

export async function countDeletedSubmissions(kv: Kv | null, userId: string, windowMinutes: number, now: Date = new Date()): Promise<number> {
  if (!kv) return 0;
  try {
    return (await recentTimes(kv, userId, windowMinutes, now)).length;
  } catch {
    return 0;
  }
}
