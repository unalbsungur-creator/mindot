import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { deletedCardTraces, users } from "@/lib/db/schema";
import { traceCutoff } from "./lib/tracePurge";
import type { MessageStatus } from "./types";

/**
 * Reading and purging `deleted_card_traces` — admin only. Who wrote a deleted
 * card must never reach any other surface. Expired rows are filtered out here
 * even before the purge removes them.
 */

export interface DeletedCardTrace {
  messageId: string;
  userId: string;
  userName: string | null;
  userEmail: string;
  statusBefore: MessageStatus;
  reported: boolean;
  deletedAt: string;
}

export async function listDeletedCardTraces(now = new Date(), limit = 100): Promise<DeletedCardTrace[]> {
  const rows = await getDb()
    .select({
      messageId: deletedCardTraces.messageId,
      userId: deletedCardTraces.userId,
      userName: users.name,
      userEmail: users.email,
      statusBefore: deletedCardTraces.statusBefore,
      reported: deletedCardTraces.reported,
      deletedAt: deletedCardTraces.deletedAt,
    })
    .from(deletedCardTraces)
    .innerJoin(users, eq(users.id, deletedCardTraces.userId))
    .where(gt(deletedCardTraces.deletedAt, traceCutoff(now)))
    .orderBy(desc(deletedCardTraces.deletedAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, deletedAt: row.deletedAt.toISOString() }));
}

/** Per account: how many traced cards it deleted, and how many of those had a report. */
export async function countDeletedCardTraces(userIds: string[], now = new Date()): Promise<Map<string, { total: number; reported: number }>> {
  if (userIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      userId: deletedCardTraces.userId,
      total: sql<number>`count(*)::int`,
      reported: sql<number>`count(*) filter (where ${deletedCardTraces.reported})::int`,
    })
    .from(deletedCardTraces)
    .where(and(inArray(deletedCardTraces.userId, userIds), gt(deletedCardTraces.deletedAt, traceCutoff(now))))
    .groupBy(deletedCardTraces.userId);
  return new Map(rows.map(({ userId, total, reported }) => [userId, { total, reported }]));
}

/** Removes expired rows; returns when the oldest remaining trace was made, for the next purge. */
export async function purgeExpiredCardTraces(now = new Date()): Promise<{ purged: number; oldestRemaining: Date | null }> {
  const db = getDb();
  const purged = await db
    .delete(deletedCardTraces)
    .where(lte(deletedCardTraces.deletedAt, traceCutoff(now)))
    .returning({ messageId: deletedCardTraces.messageId });
  const [oldest] = await db
    .select({ deletedAt: deletedCardTraces.deletedAt })
    .from(deletedCardTraces)
    .orderBy(asc(deletedCardTraces.deletedAt))
    .limit(1);
  return { purged: purged.length, oldestRemaining: oldest?.deletedAt ?? null };
}
