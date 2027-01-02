import { getCacheKv } from "@/lib/kvCache";
import { countDeletedSubmissions } from "./lib/deletedSubmissions";
import { invitationRepository, type InvitationRepository } from "@/features/invitations/repository";
import { getEffectiveStatus } from "@/features/invitations/types";
import { getModerationService } from "@/features/moderation/service";
import type { ModerationService } from "@/features/moderation/types";
import { getNoteTemplate, isTemplateAvailable } from "@/features/notes/config/templates";
import { toNoteTextAlign } from "@/features/notes/lib/textAlign";
import type { NoteTextFontFamily } from "@/features/notes/types";
import { userRepository, type UserRepository } from "@/features/users/repository";
import { CONTENT_CONSENT_VERSION } from "./consent";
import { normalizeCardContent } from "./lib/messageContent";
import { detectLanguage } from "./lib/detectLanguage";
import { isLocale } from "@/i18n/config";
import { cardLineAligns, cardTextLength, isLineByLine, plainCardText } from "@/features/notes/lib/lineText";
import { OWN_WORDS, resolveQuoteAttribution, type QuoteAttribution, type QuoteAttributionError } from "./lib/quoteAttribution";
import { messageRepository, type MessageRepository } from "./repository";
import { MESSAGE_MAX_LENGTH, type Message } from "./types";
import { DEFAULT_CARD_FONT, isSelectableFont } from "@/features/fonts/catalog";
import { isFontSelectable } from "@/features/fonts/server/selectable";

export interface SubmitMessageInput {
  content: string;
  /** "Write line by line" (notes/lib/lineText.ts); `content` holds the lines separated by "\n". */
  lineByLine?: boolean;
  /** Line by line: each line's own alignment, parallel to the lines; missing entries follow the card. */
  lineAligns?: unknown;
  templateId: string;
  /** EPIC — Kart Yazı Tipi Seçenekleri: optional — an older client build simply won't send it, and the server falls back to `DEFAULT_FONT_FAMILY` ("modern") exactly like a pre-this-feature message already does. */
  fontFamily?: string;
  /** Optional, like `fontFamily`: an older client sends nothing, and anything outside NOTE_TEXT_ALIGNS is stored as "auto" — the card's own alignment. */
  textAlign?: string;
  /** "Show the date". Absent (an older client) means hidden, the form's own default. */
  showDate?: boolean;
  authorName: string;
  isAnonymous: boolean;
  /**
   * MB-01 "Bu söz kimin?": `true` for someone else's words. The web form
   * always sends an explicit choice; a caller that sends nothing (an older
   * client build) stores the writer's own words, as every message before
   * this did. A quote needs `quoteAuthor` or `quoteAuthorUnknown`.
   */
  isQuote?: boolean;
  quoteAuthor?: string | null;
  quoteAuthorUnknown?: boolean;
  /** The writer's site language, used when the text doesn't tell (`detectLanguage`). */
  language: string;
  /** The writer chose `language` in the form: it is stored as chosen. */
  languagePicked?: boolean;
  invitationToken?: string;
  /**
   * The content-responsibility consent `WriteThoughtForm` now requires
   * before either the "Continue with Google" or the submit button is even
   * clickable (see "Mandatory content-responsibility consent" in
   * CLAUDE.md). Re-checked here too, not just trusted from the UI state
   * that produced it — the same "don't rely on client-side disabled alone"
   * principle already applied to `isAnonymous` (enforced server-side, not
   * merely respected). Rejecting an invalid/stale consent here means the
   * DB insert never happens at all — see the early return below. On
   * success, this is also persisted as a durable audit record (`messages.
   * consentAccepted`/`consentVersion`/`consentAcceptedAt`, EPIC: Consent
   * Audit Persistence) — `messageRepository.create()` re-derives the
   * actual stored values from a server-side timestamp rather than trusting
   * this input verbatim; see its own comment.
   */
  consentAccepted: boolean;
  consentVersion: string;
}

export type SubmitMessageError =
  | "auth-required"
  | "account-suspended"
  | "rate-limited"
  | "consent-required"
  | "empty-content"
  | "too-long"
  | "invalid-template"
  | "invalid-font"
  | QuoteAttributionError
  | "invitation-invalid"
  | "invitation-inactive";

// EPIC 018: a real submission-velocity cap, server-side, before any DB
// insert — closes the one gap the moderation/suspension arc (013-015)
// never covered: nothing stopped a single (even legitimate, unsuspended)
// account from flooding the moderation queue. Generous enough that a
// writer composing several notes in one sitting (e.g. birthday cards for
// multiple people) is never blocked — five in ten minutes is well beyond
// normal single-person usage.
const SUBMIT_RATE_LIMIT_MAX = 5;
export const SUBMIT_RATE_LIMIT_WINDOW_MINUTES = 10;

/**
 * Who is submitting, decided by the caller — never by this module, which
 * has no request context. `authorId` is an already-authenticated account
 * id; `fallbackAuthorName` is the display name used for a named note whose
 * typed name is blank (the web passes the session's name).
 */
export interface SubmitMessageParams extends SubmitMessageInput {
  authorId: string;
  fallbackAuthorName: string | null;
}

/** Authentication is the caller's job, so `auth-required` never comes from here. */
export type SubmitMessageServiceResult =
  /** `prescreenDeferred`: the AI pre-screen runs after the response (the caller schedules it). */
  | { ok: true; message: Message; prescreenDeferred?: boolean }
  | { ok: false; error: Exclude<SubmitMessageError, "auth-required"> };

export interface SubmitMessageDeps {
  users: Pick<UserRepository, "getById">;
  messages: Pick<MessageRepository, "countRecentByAuthor" | "create">;
  invitations: Pick<InvitationRepository, "getByToken" | "recordUse">;
  /** Cards deleted again inside the window, which still count against it (lib/deletedSubmissions). */
  countDeletedRecent?: (authorId: string, windowMinutes: number) => Promise<number>;
  /** Resolved per submission, never at module load: the provider is chosen from the environment at call time. */
  moderation: () => ModerationService;
  /** Which fonts a new card may use (features/fonts); without it, the shipped ones. */
  isFontSelectable?: (id: string) => Promise<boolean>;
}

const defaultDeps: SubmitMessageDeps = {
  users: userRepository,
  messages: messageRepository,
  invitations: invitationRepository,
  moderation: getModerationService,
  isFontSelectable,
  countDeletedRecent: (authorId, windowMinutes) => countDeletedSubmissions(getCacheKv(), authorId, windowMinutes),
};

/**
 * Validates, AI-pre-screens, and stores a thought. The AI result is
 * advisory metadata attached to the message for the admin queue — it never
 * changes the outcome here. Every message reaches this function's end the
 * same way: saved with status "pending", waiting for a human. See
 * features/moderation for the pre-screen and "Human moderation authority"
 * in CLAUDE.md for why AI never gets to publish or reject on its own.
 *
 * The check order is part of the contract (it decides which error a writer
 * sees when several apply): suspension → rate limit → consent → content →
 * template → card limit → attribution → invitation.
 */
export async function submitMessageForAuthor(
  params: SubmitMessageParams,
  deps: SubmitMessageDeps = defaultDeps
): Promise<SubmitMessageServiceResult> {
  // EPIC 013: User Blocking / Suspension. Deliberately a fresh DB read, not
  // `session.user.role`-style JWT-embedded state: a JWT only refreshes at
  // sign-in, so trusting it here would mean a newly-suspended user could
  // keep submitting for the rest of their existing session — the opposite
  // of what "suspend this account right now" is supposed to mean. This is
  // the single entry point every message-creation path goes through
  // (`/write` and `/invite/[token]` both call this same function), so
  // gating here covers both without a second check anywhere else.
  const author = await deps.users.getById(params.authorId);
  if (author?.status === "suspended") {
    return { ok: false, error: "account-suspended" };
  }

  // EPIC 018: same "fresh read, before any write" discipline as the
  // suspension check above — the caller's authenticated id, never a
  // client-supplied identity, and this happens before the DB insert, not after.
  const recentCount = await deps.messages.countRecentByAuthor(params.authorId, SUBMIT_RATE_LIMIT_WINDOW_MINUTES);
  const deletedCount = (await deps.countDeletedRecent?.(params.authorId, SUBMIT_RATE_LIMIT_WINDOW_MINUTES)) ?? 0;
  if (recentCount + deletedCount >= SUBMIT_RATE_LIMIT_MAX) {
    return { ok: false, error: "rate-limited" };
  }

  if (!params.consentAccepted || params.consentVersion !== CONTENT_CONSENT_VERSION) {
    return { ok: false, error: "consent-required" };
  }

  const content = normalizeCardContent(params.content, params.lineByLine === true, params.lineAligns);
  if (!content) {
    return { ok: false, error: "empty-content" };
  }
  if (cardTextLength(content) > MESSAGE_MAX_LENGTH) {
    return { ok: false, error: "too-long" };
  }

  const template = getNoteTemplate(params.templateId);
  if (template.id !== params.templateId || !isTemplateAvailable(template)) {
    return { ok: false, error: "invalid-template" };
  }
  if (cardTextLength(content) > MESSAGE_MAX_LENGTH) {
    return { ok: false, error: "too-long" };
  }

  // The server is the boundary: a switched-off or unknown font is refused, whatever the page offered.
  const fontFamily: NoteTextFontFamily = params.fontFamily || DEFAULT_CARD_FONT;
  const selectable = deps.isFontSelectable ?? (async (id: string) => isSelectableFont(id, []));
  if (fontFamily !== DEFAULT_CARD_FONT && !(await selectable(fontFamily))) {
    return { ok: false, error: "invalid-font" };
  }
  const textAlign = toNoteTextAlign(params.textAlign);

  // Before the invitation, whose use is recorded as soon as it's accepted.
  const attribution = resolveQuoteAttribution({
    isQuote: params.isQuote === true,
    quoteAuthor: params.quoteAuthor,
    quoteAuthorUnknown: params.quoteAuthorUnknown,
  });
  if (!attribution.ok) return { ok: false, error: attribution.error };

  let invitationId: string | null = null;
  if (params.invitationToken) {
    const invitation = await deps.invitations.getByToken(params.invitationToken);
    if (!invitation || getEffectiveStatus(invitation) !== "active") {
      return { ok: false, error: invitation ? "invitation-inactive" : "invitation-invalid" };
    }
    invitationId = invitation.id;
    await deps.invitations.recordUse(params.invitationToken);
  }

  // Anonymity is enforced here, server-side, before anything is stored —
  // the client is never trusted with it. If `isAnonymous`, the real name
  // the client sent is discarded entirely rather than stored-but-hidden.
  const authorName = params.isAnonymous
    ? "anonymous"
    : params.authorName.trim() || params.fallbackAuthorName || "anonymous";

  // The card's language is its text's, not the site's (share images and the wall
  // word their lines in it). The quote's author is not read.
  const language =
    params.languagePicked && isLocale(params.language) ? params.language : detectLanguage(content, params.language).language;

  // An "inline" provider (the dev fallback) answers at once; a "deferred"
  // one (Workers AI) runs after the response — the card is stored without a
  // result and nothing here waits for, or can be broken by, the model.
  const moderation = deps.moderation();
  const prescreenDeferred = moderation.mode === "deferred";
  const aiResult = prescreenDeferred ? null : await moderation.analyzeMessage(plainCardText(content), { language });

  const message = await deps.messages.create({
    content,
    authorId: params.authorId,
    authorName,
    isAnonymous: params.isAnonymous,
    language,
    templateId: template.id,
    fontFamily,
    textAlign,
    showDate: params.showDate === true,
    isQuote: attribution.attribution.isQuote,
    quoteAuthor: attribution.attribution.quoteAuthor,
    invitationId,
    aiModerationStatus: aiResult?.decision ?? null,
    aiModerationProvider: aiResult?.provider ?? null,
    aiModerationCategories: aiResult?.categories ?? [],
    aiModerationReason: aiResult?.reason ?? null,
    aiModerationConfidence: aiResult?.confidence ?? null,
    aiModeratedAt: aiResult?.moderatedAt ?? null,
    consentAccepted: params.consentAccepted,
    consentVersion: params.consentVersion,
  });

  return prescreenDeferred ? { ok: true, message, prescreenDeferred: true } : { ok: true, message };
}

export type SubmitRevisionServiceResult =
  /** `queued: false`: only the date setting or the alignment changed — saved at once, nothing to review. */
  | { ok: true; queued?: false }
  | { ok: false; error: "empty-content" | "too-long" | "forbidden" | "invalid-template" | QuoteAttributionError };

export interface SubmitRevisionDeps {
  messages: Pick<MessageRepository, "getById" | "submitRevision" | "setShowDate" | "setTextAlign" | "setLineAligns">;
}

const defaultRevisionDeps: SubmitRevisionDeps = { messages: messageRepository };

/**
 * Validates and proposes a content change to the author's own published
 * note (`submitMessageRevision` in features/profile/actions.ts; the caller
 * authenticates). The same normalization and limit as a new message. Someone else's (or
 * a missing) message answers "forbidden", so the result never reveals
 * another author's card. `messageRepository.submitRevision`'s atomic
 * WHERE clause (author + approved + nothing pending) is the real boundary.
 *
 * MB-01: the attribution is part of the same pending revision — a changed
 * quote author waits for a moderator exactly like changed text. A caller
 * that sends no attribution (`isQuote` undefined) proposes the live one
 * unchanged.
 *
 * `showDate` is not part of the review: it adds no content, so it is saved
 * directly; an edit that changes nothing else queues no revision.
 */
export async function submitMessageRevisionForAuthor(
  params: {
    messageId: string;
    authorId: string;
    content: string;
    isQuote?: boolean;
    quoteAuthor?: string | null;
    quoteAuthorUnknown?: boolean;
    showDate?: boolean;
    /** "Write line by line" (notes/lib/lineText.ts); `content` holds the lines separated by "\n". */
    lineByLine?: boolean;
    lineAligns?: unknown;
    /** A new design (color, format); unchanged or absent keeps the card's. */
    templateId?: string;
    textAlign?: unknown;
  },
  deps: SubmitRevisionDeps = defaultRevisionDeps
): Promise<SubmitRevisionServiceResult> {
  const content = normalizeCardContent(params.content, params.lineByLine === true, params.lineAligns);
  if (!content) return { ok: false, error: "empty-content" };
  if (cardTextLength(content) > MESSAGE_MAX_LENGTH) return { ok: false, error: "too-long" };

  const existing = await deps.messages.getById(params.messageId);
  if (!existing || existing.authorId !== params.authorId) return { ok: false, error: "forbidden" };

  let attribution: QuoteAttribution = existing.isQuote ? { isQuote: true, quoteAuthor: existing.quoteAuthor } : OWN_WORDS;
  if (params.isQuote !== undefined) {
    const resolved = resolveQuoteAttribution({ isQuote: params.isQuote, quoteAuthor: params.quoteAuthor, quoteAuthorUnknown: params.quoteAuthorUnknown });
    if (!resolved.ok) return { ok: false, error: resolved.error };
    attribution = resolved.attribution;
  }

  // A new design must be one a new card could use: a retired one is kept, never chosen.
  const templateId = params.templateId !== undefined && params.templateId !== existing.templateId ? params.templateId : undefined;
  if (templateId !== undefined) {
    const template = getNoteTemplate(templateId);
    if (template.id !== templateId || !isTemplateAvailable(template)) return { ok: false, error: "invalid-template" };
  }

  // The text and its lines, without any line's own alignment.
  const stored = existing.content ?? "";
  const lines = (value: string) => normalizeCardContent(plainCardText(value), isLineByLine(value));
  const current = normalizeCardContent(plainCardText(stored), isLineByLine(stored), cardLineAligns(stored));
  const needsReview =
    templateId !== undefined ||
    lines(content) !== lines(stored) ||
    attribution.isQuote !== Boolean(existing.isQuote) ||
    attribution.quoteAuthor !== (existing.isQuote ? existing.quoteAuthor : null);

  const textAlign = params.textAlign === undefined ? undefined : toNoteTextAlign(params.textAlign);
  const alignChanged = textAlign !== undefined && textAlign !== toNoteTextAlign(existing.textAlign);
  const lineAlignsChanged = !needsReview && content !== current;
  const dateChanged = params.showDate !== undefined && params.showDate !== existing.showDate;

  // Presentation settings apply at once, without review.
  const applySettings = async () => {
    if (alignChanged && !(await deps.messages.setTextAlign(params.messageId, params.authorId, textAlign))) return false;
    if (dateChanged && !(await deps.messages.setShowDate(params.messageId, params.authorId, params.showDate === true))) return false;
    return true;
  };

  if (!needsReview && (lineAlignsChanged || alignChanged || dateChanged)) {
    if (lineAlignsChanged && !(await deps.messages.setLineAligns(params.messageId, params.authorId, stored, content))) return { ok: false, error: "forbidden" };
    return (await applySettings()) ? { ok: true, queued: false } : { ok: false, error: "forbidden" };
  }

  const updated = await deps.messages.submitRevision(params.messageId, params.authorId, content, attribution, ...(templateId !== undefined ? [templateId] : []));
  if (!updated) return { ok: false, error: "forbidden" };
  await applySettings();
  return { ok: true };
}

export type LikeResult =
  | { ok: true; liked: boolean; likeCount: number }
  | { ok: false; error: "sign-in-required" | "unavailable" };

export interface LikeMessageDeps {
  messages: Pick<MessageRepository, "like" | "unlike">;
}

const defaultLikeDeps: LikeMessageDeps = {
  messages: messageRepository,
};

/**
 * EPIC: Message Like System, security pack 2b. Sets *this account's* like
 * on a message to `liked` (like or take back) — a desired state, not a
 * toggle, so a double click or a retry can't flip it twice. Likes need an
 * account: `userId` is always the server session's (the caller reads it),
 * and without one nothing is read or written. The guarantees live in the
 * repository: one like per account per message (unique index), the count
 * changes in the same transaction, approved messages only.
 */
export async function setMessageLike(
  params: { messageId: string; userId: string | null; liked: boolean },
  deps: LikeMessageDeps = defaultLikeDeps
): Promise<LikeResult> {
  const { userId, liked } = params;
  if (!userId) return { ok: false, error: "sign-in-required" };
  const messageId = typeof params.messageId === "string" ? params.messageId.trim() : "";
  if (!messageId || messageId.length > 100) return { ok: false, error: "unavailable" };

  if (liked) {
    const result = await deps.messages.like(messageId, { userId });
    return result.ok ? { ok: true, liked: true, likeCount: result.likeCount } : { ok: false, error: "unavailable" };
  }
  const result = await deps.messages.unlike(messageId, { userId });
  return result.ok ? { ok: true, liked: false, likeCount: result.likeCount } : { ok: false, error: "unavailable" };
}
