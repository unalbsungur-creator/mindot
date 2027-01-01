import { and, eq, lte, ne, notExists, notInArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  deletedCardTraces,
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
import { isPriorityPrescreen } from "@/features/moderation/lib/prescreenFlags";
import { DELETED_CARD_CONTENT } from "./lib/deletedCard";
import { traceCutoff } from "./lib/tracePurge";

export type DeleteCardResult =
  | { status: "deleted"; tileX: number | null; tileY: number | null; submittedAt: Date; tracedAt: Date | null }
  // An unfinished physical order or digital frame: support handles it.
  | { status: "order-in-progress" }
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
 * - an unfinished physical order or digital frame refuses the whole deletion;
 * - a card never reported or moderated is physically deleted, with no trace;
 * - otherwise (reported, taken down, rejected or flagged as priority) an empty
 *   row stays on an identity-free tombstone account, who wrote it is kept in
 *   deleted_card_traces for 90 days (admin only), and open reports are closed
 *   with no reviewer — how the admin page tells "deleted by the author".
 */
export async function deleteOwnCard(messageId: string, userId: string): Promise<DeleteCardResult> {
  return getDb().transaction(async (tx) => {
    // Ownership is this query: the row is only ever selected by its author.
    // FOR UPDATE also holds back new projects, likes and reports meanwhile.
    const [card] = await tx
      .select({
        tileX: messages.tileX,
        tileY: messages.tileY,
        createdAt: messages.createdAt,
        status: messages.status,
        aiCategories: messages.aiModerationCategories,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.authorId, userId), ne(messages.content, DELETED_CARD_CONTENT)))
      .for("update");
    if (!card) return { status: "not-found" as const };
    const now = new Date();

    // Lock the card's projects first, so an unlock being written right now is
    // seen by the statements below.
    await tx.select({ id: memoryProjects.id }).from(memoryProjects).where(eq(memoryProjects.messageId, messageId)).for("update");
    // Before any write: an order still being made, or a digital frame whose
    // access code hasn't been redeemed yet, blocks the deletion.
    const [openOrder] = await tx
      .select({ id: physicalOrders.id })
      .from(physicalOrders)
      .innerJoin(memoryProjects, eq(memoryProjects.id, physicalOrders.memoryProjectId))
      .where(and(eq(memoryProjects.messageId, messageId), notInArray(physicalOrders.status, ["completed", "cancelled"])))
      .limit(1);
    const [openFrame] = await tx
      .select({ id: memoryProjects.id })
      .from(memoryProjects)
      .where(
        and(
          eq(memoryProjects.messageId, messageId),
          eq(memoryProjects.outputType, "digital_frame"),
          ne(memoryProjects.status, "fulfilled"),
          notExists(
            tx
              .select({ id: digitalAccessCodes.id })
              .from(digitalAccessCodes)
              .where(and(eq(digitalAccessCodes.memoryProjectId, memoryProjects.id), eq(digitalAccessCodes.status, "redeemed")))
          )
        )
      )
      .limit(1);
    if (openOrder || openFrame) return { status: "order-in-progress" as const };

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

    // Expired traces go whenever someone is deleting anyway (backstop to the cron).
    await tx.delete(deletedCardTraces).where(lte(deletedCardTraces.deletedAt, traceCutoff(now)));
    // Only a reported or moderated card leaves a trace of who wrote it.
    const traced =
      reported.length > 0 || card.status === "archived" || card.status === "rejected" || isPriorityPrescreen(card.aiCategories);

    if (!traced) {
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
          pendingTemplateId: null,
          revisionSubmittedAt: null,
          revisionRejectionReason: null,
          moderationReason: null,
          aiModerationCategories: null,
          aiModerationReason: null,
          updatedAt: now,
        })
        .where(and(eq(messages.id, messageId), eq(messages.authorId, userId)));
      await tx
        .insert(deletedCardTraces)
        .values({ messageId, userId, statusBefore: card.status, reported: reported.length > 0, deletedAt: now });
    }

    return {
      status: "deleted" as const,
      tileX: card.tileX,
      tileY: card.tileY,
      submittedAt: card.createdAt,
      tracedAt: traced ? now : null,
    };
  });
}
