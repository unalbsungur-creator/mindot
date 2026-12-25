import { and, eq, ne, notExists } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  digitalAccessCodes,
  memoryPdfUnlocks,
  memoryProjects,
  messageLikes,
  messageReports,
  messages,
  notifications,
  physicalOrders,
  users,
} from "@/lib/db/schema";
import { DELETED_CARD_CONTENT } from "./lib/deletedCard";

export type DeleteCardResult =
  | { status: "deleted"; tileX: number | null; tileY: number | null; submittedAt: Date }
  // Not this user's card, or no such card: indistinguishable on purpose.
  | { status: "not-found" };

/**
 * The author deleting one of their own cards, in any state — one transaction,
 * and (like userRepository.deleteAccount, whose tombstone approach it follows)
 * a deliberate cross-table write. Irreversible. Never touches Tokens: no
 * wallet, ledger, lot or unlock row is read or written.
 *
 * - likes and the author's notifications about the card are deleted;
 * - memory projects holding a purchase (unlock, access code, order) stay as
 *   records with no link to the card; the others are deleted, which also
 *   takes the card off other people's saved lists;
 * - with no report on it, the card row itself is deleted;
 * - a reported card keeps an empty row on an identity-free tombstone account,
 *   so the moderation history has something to point at. Its open reports are
 *   closed with no reviewer — how the admin page tells "deleted by the author".
 */
export async function deleteOwnCard(messageId: string, userId: string): Promise<DeleteCardResult> {
  return getDb().transaction(async (tx) => {
    // Ownership is this query: the row is only ever selected by its author.
    // FOR UPDATE also holds back new projects, likes and reports meanwhile.
    const [card] = await tx
      .select({ tileX: messages.tileX, tileY: messages.tileY, createdAt: messages.createdAt })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.authorId, userId), ne(messages.content, DELETED_CARD_CONTENT)))
      .for("update");
    if (!card) return { status: "not-found" as const };
    const now = new Date();

    // Lock the card's projects first, so an unlock being written right now is
    // seen by the statements below.
    await tx.select({ id: memoryProjects.id }).from(memoryProjects).where(eq(memoryProjects.messageId, messageId)).for("update");
    await tx
      .delete(memoryProjects)
      .where(
        and(
          eq(memoryProjects.messageId, messageId),
          notExists(tx.select({ id: physicalOrders.id }).from(physicalOrders).where(eq(physicalOrders.memoryProjectId, memoryProjects.id))),
          notExists(tx.select({ id: memoryPdfUnlocks.id }).from(memoryPdfUnlocks).where(eq(memoryPdfUnlocks.memoryProjectId, memoryProjects.id))),
          notExists(tx.select({ id: digitalAccessCodes.id }).from(digitalAccessCodes).where(eq(digitalAccessCodes.memoryProjectId, memoryProjects.id)))
        )
      );
    await tx.update(memoryProjects).set({ messageId: null, updatedAt: now }).where(eq(memoryProjects.messageId, messageId));

    await tx.delete(messageLikes).where(eq(messageLikes.messageId, messageId));
    await tx.delete(notifications).where(and(eq(notifications.messageId, messageId), eq(notifications.recipientUserId, userId)));
    // Other people's notifications (their report was handled) stay, unlinked.
    await tx.update(notifications).set({ messageId: null, targetUrl: null }).where(eq(notifications.messageId, messageId));

    await tx
      .update(messageReports)
      .set({ status: "resolved", reviewedAt: now, reviewedBy: null })
      .where(and(eq(messageReports.messageId, messageId), eq(messageReports.status, "open")));
    // A reporter's free text may quote the card or name its author.
    const reported = await tx
      .update(messageReports)
      .set({ details: null })
      .where(eq(messageReports.messageId, messageId))
      .returning({ id: messageReports.id });

    if (reported.length === 0) {
      await tx.delete(messages).where(eq(messages.id, messageId));
    } else {
      const tombstoneId = `deleted_${crypto.randomUUID()}`;
      const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      await tx.insert(users).values({
        id: tombstoneId,
        email: `${tombstoneId}@deleted.invalid`,
        role: "user",
        deletedAt: day,
        createdAt: day,
        updatedAt: day,
      });
      await tx
        .update(messages)
        .set({
          content: DELETED_CARD_CONTENT,
          authorId: tombstoneId,
          authorName: "anonymous",
          isAnonymous: true,
          status: "archived",
          showOnPersonalWall: false,
          likeCount: 0,
          isQuote: false,
          quoteAuthor: null,
          invitationId: null,
          tileX: null,
          tileY: null,
          positionX: null,
          positionY: null,
          rotation: null,
          pendingContent: null,
          pendingIsQuote: null,
          pendingQuoteAuthor: null,
          revisionSubmittedAt: null,
          revisionRejectionReason: null,
          moderationReason: null,
          aiModerationCategories: null,
          aiModerationReason: null,
          updatedAt: now,
        })
        .where(and(eq(messages.id, messageId), eq(messages.authorId, userId)));
    }

    return { status: "deleted" as const, tileX: card.tileX, tileY: card.tileY, submittedAt: card.createdAt };
  });
}
