"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/features/auth/auth";
import { messageRepository } from "@/features/messages/repository";
import type { QuoteAttributionError, QuoteAttributionInput } from "@/features/messages/lib/quoteAttribution";
import { deleteOwnCard } from "@/features/messages/deletion";
import { recordDeletedSubmission } from "@/features/messages/lib/deletedSubmissions";
import { scheduleTracePurge } from "@/features/messages/lib/tracePurge";
import { SUBMIT_RATE_LIMIT_WINDOW_MINUTES, submitMessageRevisionForAuthor } from "@/features/messages/service";
import { scheduleModerationAlert } from "@/features/moderation/alerts/trigger";
import { userRepository } from "@/features/users/repository";
import { getCacheKv, HOME_CACHE_KEY, invalidateKvCache, tileCacheKey } from "@/lib/kvCache";
import { PUBLIC_WALL_CONSENT_VERSION } from "./lib/wallConsent";

/**
 * "Delete" on one of the caller's own cards. The account is the session's,
 * and the ownership check is deleteOwnCard's own query, so a card id that
 * isn't theirs is simply "not-found". Irreversible; Tokens are untouched.
 */
export async function deleteMyCard(
  messageId: string
): Promise<{ ok: boolean; error?: "auth-required" | "not-found" | "order-in-progress" }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "auth-required" };
  if (typeof messageId !== "string" || !messageId) return { ok: false, error: "not-found" };

  const result = await deleteOwnCard(messageId, userId);
  if (result.status === "order-in-progress") return { ok: false, error: "order-in-progress" };
  if (result.status !== "deleted") return { ok: false, error: "not-found" };

  const kv = getCacheKv();
  await recordDeletedSubmission(kv, userId, result.submittedAt, SUBMIT_RATE_LIMIT_WINDOW_MINUTES);
  if (result.tracedAt) await scheduleTracePurge(kv, result.tracedAt);
  // The homepage and the card's tile may still hold its text for a minute or so.
  const keys = [HOME_CACHE_KEY];
  if (result.tileX !== null && result.tileY !== null) keys.push(tileCacheKey(result.tileX, result.tileY));
  await invalidateKvCache(keys, kv);
  for (const path of ["/me", "/me/cards", "/board", "/", "/admin/reports", "/admin/moderation"]) revalidatePath(path);
  return { ok: true };
}

export type ProfileActionError = "auth-required" | "forbidden" | "empty-content" | "too-long" | "consent-required" | "invalid-template" | QuoteAttributionError;

export interface ProfileActionResult<T = undefined> {
  ok: boolean;
  error?: ProfileActionError;
  data?: T;
}

/** Enforced here, not just in the client form — see WALL_DESCRIPTION_MAX_LENGTH. */
const WALL_DESCRIPTION_MAX_LENGTH = 200;

/**
 * Turns the caller's own public wall on/off. Every profile setting in this
 * file re-derives the acting user from the session itself — never trusts
 * a userId passed in from the client — so one person can never change
 * another's visibility, description, or wall curation.
 *
 * Turning it on needs the owner's explicit consent every time:
 * `consentVersion` must be exactly PUBLIC_WALL_CONSENT_VERSION, or nothing
 * is written. This check — not the dialog's checkbox — is the boundary: a
 * Server Function can be called without the UI. The wall and its consent
 * (version + the database's clock) are then written in one UPDATE.
 * Turning it off needs no consent and keeps the last one on record.
 */
export async function setWallVisibility(enabled: boolean, consentVersion?: string): Promise<ProfileActionResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "auth-required" };

  if (enabled === true) {
    if (consentVersion !== PUBLIC_WALL_CONSENT_VERSION) return { ok: false, error: "consent-required" };
    const updated = await userRepository.enablePublicWallWithConsent(session.user.id, PUBLIC_WALL_CONSENT_VERSION);
    if (!updated) return { ok: false, error: "auth-required" };
  } else {
    await userRepository.disablePublicWall(session.user.id);
  }
  revalidatePath("/me");
  return { ok: true };
}

/** Trims and caps at WALL_DESCRIPTION_MAX_LENGTH server-side; an empty result clears the description (stored as null, not an empty string). */
export async function setWallDescription(description: string): Promise<ProfileActionResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "auth-required" };

  const trimmed = description.trim().slice(0, WALL_DESCRIPTION_MAX_LENGTH);
  await userRepository.setPublicWallDescription(session.user.id, trimmed || null);
  revalidatePath("/me");
  return { ok: true };
}

/**
 * Adds/removes one message from the caller's own personal wall. The real
 * ownership + eligibility boundary is `messageRepository.setShowOnPersonalWall`'s
 * atomic conditional UPDATE (authorId + approved + non-anonymous, all in
 * the WHERE clause) — a null result here covers "not yours," "doesn't
 * exist," "not approved," and "anonymous" alike, collapsed into one
 * `forbidden` error since none of those are the caller's business to
 * distinguish for a message they don't own.
 */
export async function setMessageWallVisibility(messageId: string, show: boolean): Promise<ProfileActionResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "auth-required" };

  const updated = await messageRepository.setShowOnPersonalWall(messageId, session.user.id, show);
  if (!updated) return { ok: false, error: "forbidden" };

  revalidatePath("/me/cards");
  revalidatePath("/me");
  return { ok: true };
}

/**
 * EPIC: Published Note Edit + Re-approval — proposes a content change to
 * one of the caller's own already-published messages. Never touches the
 * live, public `content` — see `messageRepository.submitRevision`'s own
 * comment for the atomic ownership/eligibility boundary this stands on
 * (author + approved + no revision already pending, all in one WHERE
 * clause). `empty-content`/`too-long` mirror `submitMessage`'s own
 * validation exactly (same normalization + Unicode-aware length check
 * against the same `MESSAGE_MAX_LENGTH`), so an edited note is held to the
 * identical bar a brand-new one already is. MB-01: `attribution`
 * (optional — an older client sends none and keeps the live one) is part
 * of the same pending revision.
 */
export async function submitMessageRevision(
  messageId: string,
  content: string,
  attribution?: QuoteAttributionInput,
  showDate?: boolean,
  lineByLine?: boolean,
  lineAligns?: unknown,
  style?: { templateId?: string; textAlign?: string }
): Promise<ProfileActionResult<{ queued: boolean }>> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "auth-required" };

  const result = await submitMessageRevisionForAuthor({
    messageId,
    authorId: session.user.id,
    content,
    ...(attribution ? { isQuote: attribution.isQuote, quoteAuthor: attribution.quoteAuthor, quoteAuthorUnknown: attribution.quoteAuthorUnknown } : {}),
    ...(typeof showDate === "boolean" ? { showDate } : {}),
    lineByLine: lineByLine === true,
    lineAligns,
    ...(typeof style?.templateId === "string" ? { templateId: style.templateId } : {}),
    ...(typeof style?.textAlign === "string" ? { textAlign: style.textAlign } : {}),
  });
  if (!result.ok) return { ok: false, error: result.error };

  const queued = result.queued !== false;
  // MN-01: an edit request joined the review queue — alert the admins after the response (never affects this result).
  if (queued) scheduleModerationAlert();
  else {
    // An alignment change shows on the board at once, like a moderation decision does.
    const card = await messageRepository.getById(messageId);
    const keys = [HOME_CACHE_KEY];
    if (card && card.tileX != null && card.tileY != null) keys.push(tileCacheKey(card.tileX, card.tileY));
    await invalidateKvCache(keys);
  }
  revalidatePath("/me/cards");
  return { ok: true, data: { queued } };
}
