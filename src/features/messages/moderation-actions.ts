"use server";

import { revalidatePath } from "next/cache";
import { isLocale } from "@/i18n/config";
import { requireAdmin } from "@/features/auth/requireAdmin";
import { notifyMessageApproved, notifyMessageRejected } from "@/features/notifications/events";
import { resolveQuoteAttribution, type QuoteAttributionError } from "./lib/quoteAttribution";
import { HOME_CACHE_KEY, invalidateKvCache, tileCacheKey } from "@/lib/kvCache";
import { messageRepository } from "./repository";
import type { Message } from "./types";

export type ModerationError = "unauthorized" | "not-found" | "already-moderated";

export interface ModerationResult {
  ok: boolean;
  error?: ModerationError;
  /** EPIC 014: the updated row (moderatedAt/moderatedBy/moderationReason included) so the client can update its local view without a full refetch. */
  message?: Message;
  /** EPIC 014: the acting admin's own display name/email, resolved server-side from the session — never client-supplied. */
  moderatorName?: string;
}

const MAX_MODERATION_REASON_LENGTH = 1000;

/**
 * Public pages read the homepage data and tiles from a short KV cache
 * (src/lib/kvCache.ts). After any decision that can change what the public
 * sees, drop the homepage entry and the message's own tile so it shows at once
 * (the TTL is only the backstop). Best effort — never fails the action.
 */
async function invalidatePublicCaches(message: Pick<Message, "tileX" | "tileY"> | undefined): Promise<void> {
  const keys = [HOME_CACHE_KEY];
  if (message && message.tileX != null && message.tileY != null) keys.push(tileCacheKey(message.tileX, message.tileY));
  await invalidateKvCache(keys);
}

/**
 * EPIC 014: trims and caps the admin-authored reason, collapsing
 * whitespace-only input to `null` — never persists a "reason" that's
 * actually just spaces, and never trusts client-side trimming alone.
 */
function normalizeReason(reason: string | undefined): string | null {
  return reason?.trim().slice(0, MAX_MODERATION_REASON_LENGTH) || null;
}

export async function approveMessage(id: string, reason?: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.status !== "pending") return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.approve(id, admin.id, normalizeReason(reason));
  if (!updated) return { ok: false, error: "already-moderated" };

  // EPIC 023: fired only after the state transition above has already
  // committed — see events.ts's own doc comment for why a notification
  // failure never unwinds or fails this action.
  await notifyMessageApproved(updated);

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}

export async function rejectMessage(id: string, reason?: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.status !== "pending") return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.reject(id, admin.id, normalizeReason(reason));
  if (!updated) return { ok: false, error: "already-moderated" };

  await notifyMessageRejected(updated);

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}

/**
 * EPIC: Approved Message Management — pulls a live, already-approved
 * message off the public board without deleting it. `requireAdmin()` is
 * re-verified here regardless of anything the client claims (the actual
 * boundary is still the repository's conditional UPDATE — this is defense
 * in depth, same shape as approve/reject above).
 */
export async function archiveMessage(id: string, reason?: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.status !== "approved") return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.archive(id, admin.id, normalizeReason(reason));
  if (!updated) return { ok: false, error: "already-moderated" };

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  revalidatePath("/board");
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}

/**
 * The inverse of archiveMessage — never recomputes placement (see
 * repository.ts's restore()), so the message reappears at the exact same
 * board coordinate it had before archiving. Never creates a new row.
 */
export async function restoreMessage(id: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.status !== "archived") return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.restore(id, admin.id);
  if (!updated) return { ok: false, error: "already-moderated" };

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  revalidatePath("/board");
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}

/**
 * EPIC: Statüye Göre Yönetim Aksiyonları — a rejected message's "geri
 * incelemeye al" action: rejected → pending. It never appeared on the
 * board (rejection happens before approval ever places it), so there's
 * no revalidatePath("/board") here — only the moderation queue changes.
 */
/**
 * EPIC: Published Note Edit + Re-approval — approves a pending revision on
 * an already-published message. `status` was, and stays, "approved" the
 * whole time (see schema.ts's `pendingContent` comment for why this is
 * deliberately not a status transition) — the repository's atomic
 * `pendingContent IS NOT NULL` guard is the real boundary, this pre-check
 * only picks a precise error message. Reuses `notifyMessageApproved`
 * as-is: its board-link target is exactly as correct for a revision
 * (the message's tile never changes) as it is for a first approval.
 */
export async function approveMessageRevision(id: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.pendingContent === null) return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.approveRevision(id, admin.id);
  if (!updated) return { ok: false, error: "already-moderated" };

  await notifyMessageApproved(updated);

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  revalidatePath("/board");
  revalidatePath("/me/cards");
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}

/**
 * The reject counterpart — `content` is never touched, only the
 * `pending*`/`revision*` bookkeeping. Reuses `notifyMessageRejected`
 * as-is (its "/me/cards" target is exactly where a rejected revision's
 * status is visible too).
 */
export async function rejectMessageRevision(id: string, reason?: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.pendingContent === null) return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.rejectRevision(id, admin.id, normalizeReason(reason));
  if (!updated) return { ok: false, error: "already-moderated" };

  await notifyMessageRejected(updated);

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  revalidatePath("/me/cards");
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}

export type CorrectQuoteAuthorResult =
  | { ok: true; message: Message }
  | { ok: false; error: "unauthorized" | "not-found" | "not-a-quote" | QuoteAttributionError };

/**
 * MB-01: a moderator corrects a quote's author ("Sözün sahibi") — on a
 * pending, published or archived note alike, and on a pending revision's
 * proposed quote. Same rules as the writer's own input
 * (`resolveQuoteAttribution`: 1–80 characters, or unknown). Never turns
 * own words into a quote or back; that stays the writer's choice.
 * `messageRepository.setQuoteAuthor`'s WHERE clause is the real boundary.
 */
export async function correctQuoteAuthor(
  id: string,
  input: { quoteAuthor: string | null; quoteAuthorUnknown: boolean }
): Promise<CorrectQuoteAuthorResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const resolved = resolveQuoteAttribution({ isQuote: true, quoteAuthor: input.quoteAuthor, quoteAuthorUnknown: input.quoteAuthorUnknown });
  if (!resolved.ok) return { ok: false, error: resolved.error };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };

  const updated = await messageRepository.setQuoteAuthor(id, resolved.attribution.quoteAuthor);
  if (!updated) return { ok: false, error: "not-a-quote" };

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  if (updated.status === "approved") {
    revalidatePath("/board");
    revalidatePath("/");
  }
  return { ok: true, message: updated };
}

export type SetMessageLanguageResult =
  | { ok: true; message: Message }
  | { ok: false; error: "unauthorized" | "invalid-language" | "not-found" };

/**
 * A moderator sets a card's language, whatever was detected. Share images are
 * keyed by what they draw and their URL carries the language, so the next one
 * is worded in it.
 */
export async function setMessageLanguage(id: string, language: string): Promise<SetMessageLanguageResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };
  if (!isLocale(language)) return { ok: false, error: "invalid-language" };

  const updated = await messageRepository.setLanguage(id, language);
  if (!updated) return { ok: false, error: "not-found" };

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  if (updated.status === "approved") {
    revalidatePath("/board");
    revalidatePath("/");
  }
  return { ok: true, message: updated };
}

export async function reconsiderMessage(id: string): Promise<ModerationResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "unauthorized" };

  const existing = await messageRepository.getById(id);
  if (!existing) return { ok: false, error: "not-found" };
  if (existing.status !== "rejected") return { ok: false, error: "already-moderated" };

  const updated = await messageRepository.reconsider(id, admin.id);
  if (!updated) return { ok: false, error: "already-moderated" };

  revalidatePath("/admin/moderation");
  await invalidatePublicCaches(updated);
  return { ok: true, message: updated, moderatorName: admin.name ?? admin.email ?? undefined };
}
