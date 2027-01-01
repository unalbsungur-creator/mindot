import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Drizzle schema — the single source of truth for the database shape.
 * Run `npm run db:generate` after editing this file, then `npm run
 * db:migrate` to apply the generated SQL. See README.md for local setup.
 */

export const userRoleEnum = pgEnum("user_role", ["user", "admin"]);
// EPIC 013: User Blocking / Suspension. Deliberately independent of
// `userRoleEnum` above — role (user/admin) governs *permissions*, this
// governs *submission eligibility*. A suspended admin keeps full admin
// access (requireAdmin() only ever checks role); they just can't submit
// new board content themselves either, same as any other suspended
// account. Two values only — no "banned"/"restricted" tier was justified
// by anything in this product: suspension already means exactly one thing
// (blocks new message submission; existing approved content is
// unaffected — see messages/actions.ts's submitMessage and CLAUDE.md's
// "Suspension semantics" section for the full reasoning).
export const userAccountStatusEnum = pgEnum("user_account_status", ["active", "suspended"]);
export const invitationStatusEnum = pgEnum("invitation_status", ["active", "used", "revoked"]);
// EPIC: E-mail Daveti — independent of `invitationStatusEnum` above: an
// invitation can be "active" (usable) while its email delivery is
// "failed" or "not_configured" — the link still works either way, see
// features/email/. "not_requested" is the default (no recipientEmail was
// given, or the invitation predates this feature).
export const invitationEmailStatusEnum = pgEnum("invitation_email_status", [
  "not_requested",
  "sent",
  "failed",
  "not_configured",
]);
// EPIC: Approved Message Management — "archived" added additively. An
// archived message was once approved and public, then pulled from the
// board by an admin without deleting it: distinct from "rejected" (which
// means a pending message was never published at all). See
// features/messages/repository.ts's archive()/restore().
export const messageStatusEnum = pgEnum("message_status", ["pending", "approved", "rejected", "archived"]);
// The AI pre-screen's verdict — see features/moderation. Distinct from
// messageStatusEnum: this is advisory input for the admin, never a
// publishing decision on its own.
export const aiModerationDecisionEnum = pgEnum("ai_moderation_decision", ["safe", "review", "blocked"]);
// EPIC 023: In-App Notifications — one value per V1 event that can produce a
// notification (see features/notifications/events.ts). Deliberately not
// open-ended free text: a strongly-typed, enum-backed set the client's
// dictionary maps to localized copy, the same "enum in the DB, label from
// the dictionary" pattern messageStatusEnum/messageReportReasonEnum etc.
// already use — never a pre-rendered, English-only string stored server-side
// (see CLAUDE.md's "Internationalization": interface language is a
// client-side concern, so notification copy is derived from `type` via the
// dictionary at render time, not frozen into one language at write time).
export const notificationTypeEnum = pgEnum("notification_type", [
  "message_approved",
  "message_rejected",
  "report_resolved",
  "report_dismissed",
]);

export const users = pgTable("users", {
  // Google's stable "sub" claim — the same value next-auth puts in the JWT
  // as `token.sub`, so a session's user id is always this table's key.
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  role: userRoleEnum("role").notNull().default("user"),
  // EPIC 009: the opaque identifier used in /u/[publicId] — never the
  // Google sub or this row's own id. Nullable at the schema level (a NOT
  // NULL column can't be added safely to a table that may already have
  // rows without a data backfill migration) but every new row gets one at
  // insert time; ensurePublicId() lazily backfills any that don't — see
  // features/users/repository.ts and "Public identifier strategy" in
  // CLAUDE.md.
  publicId: text("public_id").unique(),
  // EPIC 011: whether /u/[publicId] shows this user's personal wall to
  // strangers at all. Defaults OFF — privacy-first, opt-in — deliberately
  // different from EPIC 009's implicit "always visible" behavior; see
  // "Personal wall visibility" in CLAUDE.md.
  publicWallEnabled: boolean("public_wall_enabled").notNull().default(false),
  // EPIC 011: optional short line shown on the public wall header when the
  // wall is enabled. No DB-level length cap (same convention as every
  // other free-text column here, e.g. messages.content) — enforced
  // server-side in features/profile/actions.ts instead.
  publicWallDescription: text("public_wall_description"),
  // The public wall's explicit consent (migration 0025): the consent text
  // version the owner accepted and when, written together with
  // `publicWallEnabled = true` in one UPDATE (enablePublicWallWithConsent).
  // A wall is public only while enabled AND this version is the current
  // PUBLIC_WALL_CONSENT_VERSION (isPublicWallEligible) — walls enabled
  // before consent existed stay closed until their owner accepts. Turning
  // the wall off keeps the last consent; turning it on again asks again.
  // The CHECK keeps the two columns set or NULL together.
  publicWallConsentVersion: text("public_wall_consent_version"),
  publicWallConsentAt: timestamp("public_wall_consent_at", { withTimezone: true }),
  // EPIC 013: account-level submission eligibility — see
  // `userAccountStatusEnum`'s own comment for why this is a separate
  // concept from `role`. `statusReason`/`statusChangedAt`/`statusChangedBy`
  // mirror `messages.moderatedAt`/`moderatedBy`'s shape exactly: the most
  // recent status-changing action's audit trail, overwritten (not
  // appended) by every subsequent suspend/unsuspend — a full history
  // table was deliberately not built for this MVP (see the "Suspension
  // reason" section of CLAUDE.md for why, and how this differs from the
  // separately-scoped EPIC 014 message-moderation-reason work).
  // `statusReason` is cleared to null on unsuspend, since a stale "why
  // suspended" note is meaningless once the account is active again.
  status: userAccountStatusEnum("status").notNull().default("active"),
  statusReason: text("status_reason"),
  statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
  statusChangedBy: text("status_changed_by").references((): AnyPgColumn => users.id),
  // EPIC 030: Dedicated Admin Username/Password Authentication. Additive,
  // all-nullable-or-defaulted columns so every existing Google-authenticated
  // row is completely unaffected (they never get a username/passwordHash —
  // Credentials sign-in is exclusively for the one admin account that needs
  // to reach /admin independently of Google OAuth being reachable). Deliberately
  // on this same table, not a new one: this is still the one `role === "admin"`
  // RBAC model everything else already checks, just a second way to prove
  // identity for it — see "Public identifier strategy"-style reasoning above.
  // Never exposed through `User`/`toUser()` (features/users/repository.ts) —
  // only a narrow, dedicated `getCredentialsByEmail` read touches these, so
  // a password hash can never leak into `/admin/users`' listing or any
  // other place a plain `User` object already flows to a client. EPIC 036:
  // sign-in is looked up by `email` now, not `username` — this column
  // stays (still unique, still populated for the one admin row) but is no
  // longer the credentials lookup key.
  username: text("username").unique(),
  // scrypt hash, self-describing as "scrypt:<saltHex>:<hashHex>" — see
  // features/users/lib/password.ts. Null for every Google-only account.
  passwordHash: text("password_hash"),
  // Login-attempt throttling for the one credentials-capable account —
  // DB-persisted (not in-memory) so it survives serverless/multi-instance
  // deployment and a server restart, unlike a plain in-process counter.
  // Reset to 0/null on a successful credentials sign-in; incremented on
  // each failed one; `lockedUntil` is set only once the threshold is hit —
  // see recordFailedLogin()/recordSuccessfulLogin().
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  // Account deletion: set only on a *tombstone* row — the PII-free,
  // random-id stand-in that retained records (ledger, orders, anonymized
  // messages) are re-pointed to when a user deletes their account. The
  // deleted user's own row (keyed by their Google sub) is removed
  // physically; see userRepository.deleteAccount. A tombstone can never
  // sign in: it has no password hash and its id is no provider's subject.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check(
    "users_public_wall_consent_pair",
    sql`(${table.publicWallConsentVersion} is null) = (${table.publicWallConsentAt} is null)`
  ),
]);

export const invitations = pgTable("invitations", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  // Only ever written as "active", "used", or "revoked" directly — never
  // "expired". Expiry is always computed from `expiresAt` at read time via
  // getEffectiveStatus(), the same rule EPIC 002 established.
  status: invitationStatusEnum("status").notNull().default("active"),
  recipientEmail: text("recipient_email"),
  // EPIC: E-mail Daveti — set once, right after creation, by the same
  // Server Action that inserts the row (never by the email provider
  // itself) — see features/invitations/actions.ts's createInvitation.
  emailStatus: invitationEmailStatusEnum("email_status").notNull().default("not_requested"),
  maxUses: integer("max_uses").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  createdBy: text("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  usedAt: timestamp("used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/**
 * Assigns the order new approvals are placed on the board. A Postgres
 * sequence (not a counted column) so concurrent approvals get distinct,
 * gap-tolerant values safely — see features/board/lib/placement.ts.
 */
export const messagePlacementSeq = pgSequence("message_placement_seq", { startWith: 1 });

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    content: text("content").notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    authorName: text("author_name").notNull(),
    isAnonymous: boolean("is_anonymous").notNull().default(false),
    // EPIC 011: independent per-message curation for the personal wall.
    // Being approved + named makes a message *eligible* for the personal
    // wall; this is the owner's separate choice of whether it actually
    // shows there. Never affects the global board, which reads only
    // status/tileX/tileY. Defaults true so existing approved+named rows
    // keep behaving like EPIC 009 (visible) the moment an owner opts back
    // into a public wall — publicWallEnabled above (default OFF) is the
    // new privacy gate, not this column.
    showOnPersonalWall: boolean("show_on_personal_wall").notNull().default(true),
    // EPIC: Message Like System — a denormalized counter kept in sync with
    // message_likes below (real per-identity dedup rows) so the homepage's
    // "most liked" query can ORDER BY this directly instead of a
    // COUNT()/JOIN on every load. See features/messages/repository.ts's
    // like()/countApproved()/listTopLikedApproved().
    likeCount: integer("like_count").notNull().default(0),
    language: text("language").notNull(),
    // References a NoteTemplate.id from the code-defined template registry
    // (features/notes/config/templates.ts) — templates aren't database rows.
    templateId: text("template_id").notNull(),
    // EPIC — Kart Yazı Tipi Seçenekleri: the writer's chosen text typeface
    // ("modern" | "classic" | "handwritten" | "typewriter") — independent
    // of templateId's own paper/shape. NOT NULL DEFAULT 'modern' so this
    // additive column backfills every pre-existing row to "modern" as part
    // of the migration itself (a plain constant-default ADD COLUMN, not a
    // full table rewrite) — no app-level `?? "modern"` fallback needed
    // anywhere downstream.
    fontFamily: text("font_family").notNull().default("modern"),
    // The writer's text alignment (`NoteTextAlign`). NOT NULL DEFAULT
    // 'auto' backfills every existing row to "auto" — the card's own
    // alignment, exactly what it drew before — in the migration itself.
    // Fixed at writing time: a revision changes `content` only.
    textAlign: text("text_align").notNull().default("auto"),
    // MB-01 "Bu söz kimin?": whether the note is a quote, and whose. false
    // (the writer's own words) for every row written before this existed.
    // `quoteAuthor` null on a quote means "unknown"; on own words it is
    // always null (CHECK below). Rules: features/messages/lib/quoteAttribution.ts.
    isQuote: boolean("is_quote").notNull().default(false),
    quoteAuthor: text("quote_author"),
    // "Show the date": whether share images, PDFs and the owner's list print
    // the creation day. A presentation setting, not content — the author
    // changes it directly, without review. Migration 0032 set every card
    // written before it to true (they were all dated).
    showDate: boolean("show_date").notNull().default(false),
    invitationId: text("invitation_id").references(() => invitations.id),
    status: messageStatusEnum("status").notNull().default("pending"),
    // Null until the message is approved and placed — see placement.ts.
    tileX: integer("tile_x"),
    tileY: integer("tile_y"),
    positionX: real("position_x"),
    positionY: real("position_y"),
    rotation: real("rotation"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // Human moderation — the only thing that can move a message out of
    // "pending". Distinct from the AI fields below, which are advisory.
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    moderatedBy: text("moderated_by").references(() => users.id),
    // EPIC 014: the acting admin's own written justification for their most
    // recent approve/reject/archive decision — optional, admin-authored,
    // distinct from `aiModerationReason` (an AI pre-screen's advisory
    // output, never a human's) and from `users.statusReason` (EPIC 013's
    // account-suspension reason — a different entity, a different
    // decision). Follows `moderatedAt`/`moderatedBy`'s own established
    // shape exactly: the latest decision's reason only, overwritten (not
    // appended) by every subsequent transition — restore()/reconsider()
    // deliberately clear this to null rather than leaving a stale reason
    // from a since-reversed decision attached to the message's new state.
    // No separate audit-history table: the state machine already discards
    // moderation history on every transition (moderatedAt/moderatedBy are
    // themselves overwritten, not appended), so introducing history only
    // for this one new field would be inconsistent, not more correct.
    moderationReason: text("moderation_reason"),
    // AI pre-screen, recorded at submission time. Nullable so rows from
    // before this feature existed remain valid; never used to auto-publish
    // or auto-reject — see features/moderation and moderation-actions.ts.
    aiModerationStatus: aiModerationDecisionEnum("ai_moderation_status"),
    aiModerationProvider: text("ai_moderation_provider"),
    aiModerationCategories: text("ai_moderation_categories").array(),
    aiModerationReason: text("ai_moderation_reason"),
    aiModerationConfidence: real("ai_moderation_confidence"),
    aiModeratedAt: timestamp("ai_moderated_at", { withTimezone: true }),
    // EPIC: Consent Audit Persistence — a durable record that the writer
    // accepted the content-responsibility consent (features/messages/
    // consent.ts) at submission time, not just a same-request check that
    // left no trace. `consentAccepted` defaults false (safe for any insert
    // that doesn't set it, e.g. seed.ts's raw insert) so pre-existing rows
    // and any future non-submitMessage insert are never misrepresented as
    // consented. `consentVersion`/`consentAcceptedAt` are nullable and
    // independent of each other only in the sense that both stay null
    // together — messageRepository.create() is what enforces they're only
    // ever set as a matched pair with a real server timestamp, never a
    // client-supplied one. Never backfilled for rows that predate this
    // column: whether an already-published message's author actually saw
    // and accepted this exact consent text can't be reliably reconstructed,
    // so the honest state for those rows is "not recorded," not "true."
    consentAccepted: boolean("consent_accepted").notNull().default(false),
    consentVersion: text("consent_version"),
    consentAcceptedAt: timestamp("consent_accepted_at", { withTimezone: true }),
    // EPIC: Published Note Edit + Re-approval — a proposed content change
    // to an already-*approved* message, awaiting the same human moderation
    // "approved" itself already requires. Deliberately NOT a new
    // `messageStatusEnum` value: `status` stays "approved" for the entire
    // life of a pending revision, so every existing public read path
    // (board tile query, homepage hero notes, share-card rendering, the
    // personal wall) keeps reading `content` — the live, already-approved
    // text — with zero changes, and a pending edit is invisible to anyone
    // but its author and an admin by construction, not by an added filter
    // anywhere. `pendingContent` null means "no revision in flight"; that
    // (not a status value) is the flag every revision query/action
    // branches on. Mirrors `moderationReason`'s own established shape:
    // one slot, overwritten by the next transition, no separate history
    // table — see that column's comment above for why a full audit table
    // was deliberately rejected for the same kind of field.
    pendingContent: text("pending_content"),
    // MB-01: the attribution a pending revision proposes, applied together
    // with `pendingContent` and cleared with it. `pendingIsQuote` null means
    // the revision keeps the live attribution (a revision submitted before
    // this existed); `pendingContent` stays the one "revision in flight" flag.
    pendingIsQuote: boolean("pending_is_quote"),
    pendingQuoteAuthor: text("pending_quote_author"),
    // The design (color and format included — it is all one template id) a
    // pending revision proposes; null keeps the live one. Migration 0034.
    pendingTemplateId: text("pending_template_id"),
    revisionSubmittedAt: timestamp("revision_submitted_at", { withTimezone: true }),
    // The admin's decision on the most recent revision — set by both
    // approve (content applied, then cleared alongside pendingContent) and
    // reject (content discarded, reason kept until the author's next
    // submission clears it). Same "who/when" shape as moderatedAt/
    // moderatedBy above, kept as its own pair rather than reused, since
    // approving/rejecting a *revision* is a distinct decision from the
    // original approve/reject of the message itself.
    revisionReviewedAt: timestamp("revision_reviewed_at", { withTimezone: true }),
    revisionReviewedBy: text("revision_reviewed_by").references(() => users.id),
    revisionRejectionReason: text("revision_rejection_reason"),
  },
  (table) => [
    // The public tile query: approved messages for one tile.
    index("messages_status_tile_idx").on(table.status, table.tileX, table.tileY),
    // The moderation queue: pending/reviewed, newest first.
    index("messages_status_created_idx").on(table.status, table.createdAt),
    // EPIC 009: one author's private archive and public wall — both filter
    // on authorId first (status/isAnonymous narrow further for the public
    // wall), then order by createdAt.
    index("messages_author_created_idx").on(table.authorId, table.createdAt),
    // The homepage's "most liked" query: approved messages ordered by like count.
    index("messages_status_like_count_idx").on(table.status, table.likeCount),
    // Exactly `NOTE_TEXT_ALIGNS` (features/notes/lib/textAlign.ts).
    check("messages_text_align_check", sql`${table.textAlign} in ('auto', 'left', 'center', 'right')`),
    // MB-01: own words never carry an author; an author is 1–80 characters (QUOTE_AUTHOR_MAX_LENGTH).
    check(
      "messages_quote_author_check",
      sql`(${table.isQuote} or ${table.quoteAuthor} is null) and (${table.quoteAuthor} is null or char_length(${table.quoteAuthor}) between 1 and 80)`
    ),
    check(
      "messages_pending_quote_author_check",
      sql`(${table.pendingIsQuote} is true or ${table.pendingQuoteAuthor} is null) and (${table.pendingQuoteAuthor} is null or char_length(${table.pendingQuoteAuthor}) between 1 and 80)`
    ),
  ]
);

/**
 * EPIC: Message Like System — one row per (message, identity) that has
 * liked it, the real dedup mechanism behind messages.likeCount above.
 * Exactly one of userId/anonymousId is set per row:
 *   - Signed-in visitor: userId set, a real identity — the partial unique
 *     index below makes a second like from the same account a no-op at
 *     the database level, not just a client-side check.
 *   - anonymousId set: legacy only. Until security pack 2b (2026-11-14)
 *     a signed-out visitor could like under a client-generated browser id
 *     (src/lib/anonymousId.ts) — trivially reset, never a real identity.
 *     Likes now need an account and nothing writes such rows any more; the
 *     existing ones are kept so the counts they make up stay unchanged, and
 *     no account can remove them.
 */
export const messageLikes = pgTable(
  "message_likes",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id),
    userId: text("user_id").references(() => users.id),
    anonymousId: text("anonymous_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("message_likes_message_user_idx")
      .on(table.messageId, table.userId)
      .where(sql`${table.userId} is not null`),
    uniqueIndex("message_likes_message_anon_idx")
      .on(table.messageId, table.anonymousId)
      .where(sql`${table.anonymousId} is not null`),
    index("message_likes_message_idx").on(table.messageId),
  ]
);

/**
 * Who wrote a deleted card that had been reported or moderated — hidden,
 * admin-only, kept 90 days (features/messages/lib/tracePurge). Not a column on
 * `messages`, so no card query can ever return it. Migration 0033.
 */
export const deletedCardTraces = pgTable(
  "deleted_card_traces",
  {
    messageId: text("message_id")
      .primaryKey()
      .references(() => messages.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    statusBefore: messageStatusEnum("status_before").notNull(),
    reported: boolean("reported").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("deleted_card_traces_user_idx").on(table.userId), index("deleted_card_traces_deleted_idx").on(table.deletedAt)]
);

// EPIC 012: User Content Reporting — categories a reporter picks from,
// grounded in the actual product terminology already used in
// community-guidelines/terms (illegal content, harassment, spam, etc.),
// not invented speculatively. "other" is the escape hatch for anything not
// covered, paired with the free-text `details` field on the row itself.
export const messageReportReasonEnum = pgEnum("message_report_reason", [
  "spam",
  "harassment",
  "hate",
  "sexual_content",
  "violence",
  "illegal",
  "copyright",
  "other",
]);
// A minimal, independent lifecycle — never confused with messageStatusEnum
// above. A report's own status only ever describes whether an admin has
// finished looking at *the report*; it has no bearing on, and is never
// derived from, the reported message's own moderation status.
export const messageReportStatusEnum = pgEnum("message_report_status", ["open", "resolved", "dismissed"]);

/**
 * EPIC 012: User Content Reporting — one row per report. Exactly one of
 * `reporterId`/`anonymousReporterId` is set per row, the identical
 * dedup shape `messageLikes` already established above (signed-in identity
 * vs. this browser's client-generated localStorage id from
 * src/lib/anonymousId.ts) — reused rather than inventing a second
 * "who did this" pattern. The partial unique indexes below are the real
 * "can't report the same message twice" boundary, enforced at the database
 * level, not just a client-side disabled button.
 *
 * Filing a report never touches `messages.status` — see
 * features/reports/actions.ts: this table is advisory input for an admin,
 * exactly like AI pre-screening, never a publishing/removal decision on
 * its own. `reviewedAt`/`reviewedBy` mirror `messages.moderatedAt`/
 * `moderatedBy`'s shape for the same "who and when" audit purpose, kept as
 * a separate pair of columns on this table (not reused from `messages`)
 * since resolving/dismissing a *report* is a distinct action from
 * approving/rejecting/archiving the *message* it's about.
 */
export const messageReports = pgTable(
  "message_reports",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id),
    reporterId: text("reporter_id").references(() => users.id),
    anonymousReporterId: text("anonymous_reporter_id"),
    reason: messageReportReasonEnum("reason").notNull(),
    details: text("details"),
    status: messageReportStatusEnum("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => users.id),
  },
  (table) => [
    uniqueIndex("message_reports_message_reporter_idx")
      .on(table.messageId, table.reporterId)
      .where(sql`${table.reporterId} is not null`),
    uniqueIndex("message_reports_message_anon_idx")
      .on(table.messageId, table.anonymousReporterId)
      .where(sql`${table.anonymousReporterId} is not null`),
    index("message_reports_status_created_idx").on(table.status, table.createdAt),
    index("message_reports_message_idx").on(table.messageId),
  ]
);

// --- Memory / print / physical gift (EPIC 006) ---
// See src/features/memories/ and "Memory preservation architecture" in
// CLAUDE.md. A memory project always has exactly one `createdBy` (the
// person preserving the thought) which is deliberately NOT assumed to be
// the message's author — see "message author vs memory creator" there.

export const memoryOutputTypeEnum = pgEnum("memory_output_type", [
  "personal_pdf",
  "digital_frame",
  "physical_gift",
]);
export const memoryCaptureModeEnum = pgEnum("memory_capture_mode", ["note_only", "note_with_surrounding"]);
export const memoryProjectStatusEnum = pgEnum("memory_project_status", ["draft", "ready", "fulfilled"]);
export const digitalAccessCodeStatusEnum = pgEnum("digital_access_code_status", [
  "active",
  "redeemed",
  "expired",
  "revoked",
]);
export const physicalOrderStatusEnum = pgEnum("physical_order_status", [
  "pending",
  "awaiting_dilekkutum_order",
  "matched",
  "in_production",
  "packaged",
  "shipped",
  "completed",
  "cancelled",
]);

export const memoryProjects = pgTable("memory_projects", {
  id: text("id").primaryKey(),
  // NULL only for a deleted account's retained project: deleteAccount clears
  // the link to the account's own card so the card's tombstone and the
  // purchase records' tombstone can't be joined through it (migration 0031).
  messageId: text("message_id").references(() => messages.id),
  // The memory creator / purchaser — never assumed to be messages.authorId.
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  captureMode: memoryCaptureModeEnum("capture_mode").notNull(),
  outputType: memoryOutputTypeEnum("output_type").notNull(),
  // References a FrameTemplate.id from the code-defined registry
  // (features/memories/config/frameTemplates.ts) — not a database row,
  // same pattern as messages.templateId.
  frameTemplateId: text("frame_template_id"),
  status: memoryProjectStatusEnum("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const digitalAccessCodes = pgTable("digital_access_codes", {
  id: text("id").primaryKey(),
  // Null until redeemed: a code can be issued from an external sale before
  // anyone has told MINDOT which project it belongs to — see
  // "Digital product & access code flow" in CLAUDE.md.
  memoryProjectId: text("memory_project_id").references(() => memoryProjects.id),
  code: text("code").notNull().unique(),
  status: digitalAccessCodeStatusEnum("status").notNull().default("active"),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  redeemedBy: text("redeemed_by").references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  // Provider-neutral: "manual" today; "shoppier" once real integration
  // exists — see features/moderation-style provider abstraction in
  // features/memories/providers/.
  externalProvider: text("external_provider"),
  externalReference: text("external_reference"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const physicalOrders = pgTable("physical_orders", {
  id: text("id").primaryKey(),
  memoryProjectId: text("memory_project_id")
    .notNull()
    .references(() => memoryProjects.id),
  // Human-typeable, e.g. "MND-2026-7K3PXQ9H" — entered into the DilekKutum
  // order note to manually match the two orders. Never sequential.
  orderNumber: text("order_number").notNull().unique(),
  status: physicalOrderStatusEnum("status").notNull().default("pending"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- MINDOT Tokens / paid PDF unlocks ---
// 1 Token unlocks one Memory Project's PDF permanently (re-downloads are
// free) — tokens are spent per unlock, never per download request.
// `token_ledger` is the append-only audit source of truth;
// `token_wallets.balance` is its projection and the row an atomic
// conditional `UPDATE ... WHERE balance >= n` locks, so the invariant is
// balance == SUM(ledger.amount) per user. Ledger rows are never updated or
// deleted — corrections are new `adjustment`/`refund` rows. Migration 0022's
// triggers enforce that (the one exception: account deletion re-pointing
// user_id/created_by to its own tombstone, re-checked at COMMIT; the same
// migration makes tombstone rows immutable and lets deleted_at be set only
// by INSERT). Every
// constraint below is the database-level backstop, not a substitute for
// the repository's atomic write path.

export const tokenLedgerTypeEnum = pgEnum("token_ledger_type", [
  "grant",
  "purchase",
  "subscription",
  "consume",
  "refund",
  "adjustment",
]);
export const memoryPdfUnlockSourceEnum = pgEnum("memory_pdf_unlock_source", [
  "token",
  "legacy_access_code",
  "admin",
  "legacy_grandfathered",
]);

// No row means a zero balance — created lazily on a user's first ledger entry.
export const tokenWallets = pgTable(
  "token_wallets",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id),
    balance: integer("balance").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("token_wallets_balance_non_negative", sql`${table.balance} >= 0`)]
);

export const tokenLedger = pgTable(
  "token_ledger",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    // Signed: +N for grant/purchase/subscription/refund, -N for consume.
    amount: integer("amount").notNull(),
    type: tokenLedgerTypeEnum("type").notNull(),
    // The wallet balance right after this entry — for history display and audit.
    balanceAfter: integer("balance_after").notNull(),
    // What this entry is about, e.g. ("memory_project", projectId) for a
    // consume, ("token_ledger", consumeEntryId) for a refund.
    referenceType: text("reference_type"),
    referenceId: text("reference_id"),
    // Required on every entry, so a retried request/webhook/form submit
    // can never write the same movement twice.
    idempotencyKey: text("idempotency_key").notNull().unique(),
    // Future store/web purchases: the provider's own transaction id.
    externalProvider: text("external_provider"),
    externalReference: text("external_reference"),
    // The admin behind a grant/adjustment; null for system-originated entries.
    createdBy: text("created_by").references(() => users.id),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("token_ledger_amount_non_zero", sql`${table.amount} <> 0`),
    check("token_ledger_balance_after_non_negative", sql`${table.balanceAfter} >= 0`),
    // A user's history, newest first.
    index("token_ledger_user_created_idx").on(table.userId, table.createdAt),
    // One provider transaction can only ever credit tokens once.
    uniqueIndex("token_ledger_external_ref_idx")
      .on(table.externalProvider, table.externalReference)
      .where(sql`${table.externalProvider} is not null and ${table.externalReference} is not null`),
    // The first-share reward is credited at most once per account. The
    // repository's wallet lock already serializes the claim; this is the
    // backstop. A deleted account's entry moves to its own fresh tombstone,
    // so re-pointing never collides here.
    uniqueIndex("token_ledger_first_share_reward_idx")
      .on(table.userId)
      .where(sql`${table.referenceType} = 'first_share_reward'`),
  ]
);

export const memoryPdfUnlocks = pgTable(
  "memory_pdf_unlocks",
  {
    id: text("id").primaryKey(),
    // Unique: a project's PDF can only ever be unlocked (and charged) once.
    memoryProjectId: text("memory_project_id")
      .notNull()
      .unique()
      .references(() => memoryProjects.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    source: memoryPdfUnlockSourceEnum("source").notNull(),
    // The consume entry that paid for this unlock; null for non-token sources.
    ledgerEntryId: text("ledger_entry_id")
      .unique()
      .references(() => tokenLedger.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "memory_pdf_unlocks_token_has_ledger_entry",
      sql`${table.source} <> 'token' or ${table.ledgerEntryId} is not null`
    ),
    index("memory_pdf_unlocks_user_created_idx").on(table.userId, table.createdAt),
  ]
);

// EPIC 023: In-App Notifications — one row per (recipient, event). See
// features/notifications/ for the repository/actions/event-integration and
// "Notifications" in CLAUDE.md for the full architecture writeup. Deliberately
// minimal: no title/body text columns (see notificationTypeEnum's own comment
// above for why — content is derived client-side from `type`), no delivery
// channel/status columns (in-app only, V1), no read-receipt history beyond
// the single `readAt` timestamp every other "moderated"-style entity in this
// schema already uses for its own single most-recent state change.
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    recipientUserId: text("recipient_user_id")
      .notNull()
      .references(() => users.id),
    type: notificationTypeEnum("type").notNull(),
    // Exactly one of these is populated per V1 event type — messageId alone
    // for message_approved/message_rejected, both for report_resolved/
    // report_dismissed (a report is always about a message). No CHECK
    // constraint enforcing that pairing: both are optional context a reader
    // can follow, not something a query branches on.
    messageId: text("message_id").references(() => messages.id),
    reportId: text("report_id").references(() => messageReports.id),
    // Precomputed at creation time from already-public destinations only
    // (see events.ts) — never a route invented for this feature. Null means
    // safely non-clickable, not a broken link.
    targetUrl: text("target_url"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The full-history page's only read path: one recipient, newest first.
    index("notifications_recipient_created_idx").on(table.recipientUserId, table.createdAt),
    // countUnreadForUser / markAllAsRead's WHERE: one recipient, unread only.
    index("notifications_recipient_read_idx").on(table.recipientUserId, table.readAt),
  ]
);

// User blocking — directional: a row means `blocker` no longer sees
// `blocked`'s *named* content (board notes, personal wall, direct note
// pages). Never the reverse, and never anonymous notes: hiding those would
// let a blocker infer who wrote them, breaking the anonymity contract (see
// features/blocks/). Visibility is applied at read time only — blocking
// never changes a message's status, moderation, or reports. The composite
// primary key makes a repeated block a no-op; the reverse index serves
// account deletion, which removes both directions (userRepository.deleteAccount).
export const userBlocks = pgTable(
  "user_blocks",
  {
    blockerUserId: text("blocker_user_id")
      .notNull()
      .references(() => users.id),
    blockedUserId: text("blocked_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerUserId, table.blockedUserId] }),
    check("user_blocks_not_self", sql`${table.blockerUserId} <> ${table.blockedUserId}`),
    index("user_blocks_blocked_idx").on(table.blockedUserId),
  ]
);

// Sign in with Apple: the Apple refresh token from each Apple sign-in,
// kept only so it can be revoked at Apple when the account is deleted (App
// Review 5.1.1(v)). Encrypted before it ever reaches this table (AES-256-GCM
// under AUTH_APPLE_TOKEN_KEY, bound to user_id — see
// features/auth/lib/appleTokenCrypto.ts); never plaintext, never the
// client secret or private key. One row per Apple account and client
// (`web` = the Services ID flow, `ios` = the native app's bundle ID — Apple
// issues and revokes each under its own client_id), replaced on each Apple
// sign-in from that client; rows that predate the column are `web`.
// Google/admin accounts never have one. Removed inside
// userRepository.deleteAccount's transaction.
export const appleTokenClientEnum = pgEnum("apple_token_client", ["web", "ios"]);

export const appleSignInTokens = pgTable(
  "apple_sign_in_tokens",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    client: appleTokenClientEnum("client").notNull().default("web"),
    encryptedRefreshToken: text("encrypted_refresh_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.client] })]
);

export const mobilePlatformEnum = pgEnum("mobile_platform", ["ios", "android"]);

// Mobile app sessions — the native apps can't hold the web's JWT cookie, so
// each signed-in device gets one row here. Only SHA-256 hashes of refresh
// tokens are stored, never the tokens themselves. On each rotation the old
// hash moves to `previous_refresh_token_hash`: presenting that immediately
// previous token again is treated as reuse (a stolen token) and revokes the
// session. Only one generation back is kept — no separate token history.
// Not ON DELETE CASCADE, like every other FK to users.id: account deletion
// removes these explicitly in userRepository.deleteAccount.
export const mobileSessions = pgTable(
  "mobile_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    refreshTokenHash: text("refresh_token_hash").notNull().unique(),
    previousRefreshTokenHash: text("previous_refresh_token_hash"),
    platform: mobilePlatformEnum("platform").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("mobile_sessions_user_idx").on(table.userId)]
);


// Token purchase lots and refunds (additive refund foundation).
// Existing token_ledger rows remain untouched. Historical purchases are not
// assigned to lots automatically because the old ledger does not preserve
// per-purchase consumption attribution.
export const tokenPurchaseLots = pgTable(
  "token_purchase_lots",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    provider: text("provider").notNull().default("shopier"),
    externalOrderReference: text("external_order_reference").notNull(),
    packageId: text("package_id").notNull(),
    packageTokens: integer("package_tokens").notNull(),
    paidAmountKurus: integer("paid_amount_kurus").notNull(),
    creditedLedgerEntryId: text("credited_ledger_entry_id").notNull().unique().references(() => tokenLedger.id),
    paymentApprovedAt: timestamp("payment_approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("token_purchase_lots_provider_order_idx").on(table.provider, table.externalOrderReference),
    index("token_purchase_lots_user_created_idx").on(table.userId, table.createdAt),
    check("token_purchase_lots_tokens_positive", sql`${table.packageTokens} > 0`),
    check("token_purchase_lots_amount_non_negative", sql`${table.paidAmountKurus} >= 0`),
  ]
);

export const tokenPurchaseAllocations = pgTable(
  "token_purchase_allocations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    consumeLedgerEntryId: text("consume_ledger_entry_id").notNull().references(() => tokenLedger.id),
    sourceLedgerEntryId: text("source_ledger_entry_id").notNull().references(() => tokenLedger.id),
    purchaseLotId: text("purchase_lot_id").references(() => tokenPurchaseLots.id),
    sourceType: text("source_type").notNull(),
    amount: integer("amount").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("token_purchase_allocations_consume_source_ledger_idx")
      .on(table.consumeLedgerEntryId, table.sourceLedgerEntryId),
    index("token_purchase_allocations_source_ledger_idx").on(table.sourceLedgerEntryId),
    index("token_purchase_allocations_consume_idx").on(table.consumeLedgerEntryId),
    index("token_purchase_allocations_lot_created_idx").on(table.purchaseLotId, table.createdAt),
    check("token_purchase_allocations_amount_positive", sql`${table.amount} > 0`),
    check(
      "token_purchase_allocations_source_valid",
      sql`${table.sourceType} in ('purchase', 'reward', 'admin_grant', 'other')`
    ),
    check(
      "token_purchase_allocations_purchase_has_lot",
      sql`${table.sourceType} <> 'purchase' or ${table.purchaseLotId} is not null`
    ),
    check(
      "token_purchase_allocations_nonpurchase_has_no_lot",
      sql`${table.sourceType} = 'purchase' or ${table.purchaseLotId} is null`
    ),
  ]
);

export const tokenRefundStatusEnum = pgEnum("token_refund_status", [
  "pending_external_refund",
  "external_refund_confirmed",
  "cancelled",
]);

export const tokenRefunds = pgTable(
  "token_refunds",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    purchaseLotId: text("purchase_lot_id").notNull().references(() => tokenPurchaseLots.id),
    status: tokenRefundStatusEnum("status").notNull().default("pending_external_refund"),
    refundAmountKurus: integer("refund_amount_kurus").notNull(),
    tokensReversed: integer("tokens_reversed").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    externalRefundReference: text("external_refund_reference"),
    createdBy: text("created_by").notNull().references(() => users.id),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("token_refunds_lot_created_idx").on(table.purchaseLotId, table.createdAt),
    uniqueIndex("token_refunds_external_ref_idx")
      .on(table.externalRefundReference)
      .where(sql`${table.externalRefundReference} is not null`),
    check("token_refunds_amount_non_negative", sql`${table.refundAmountKurus} >= 0`),
    check("token_refunds_tokens_non_negative", sql`${table.tokensReversed} >= 0`),
    check(
      "token_refunds_confirmation_pair",
      sql`(${table.status} = 'external_refund_confirmed') = (${table.confirmedAt} is not null)`
    ),
    check(
      "token_refunds_external_reference_pair",
      sql`(${table.status} = 'external_refund_confirmed') = (${table.externalRefundReference} is not null)`
    ),
  ]
);


// MN-01 moderation alerts (migration 0030, hand-written SQL — keep the two in
// step). No email address is stored: recipients are HMAC-SHA256 digests
// (features/moderation/alerts/lib/addressHash.ts). See that feature's
// repository.ts for how the cycle, the lease and the fencing token are used.
export const moderationAlertState = pgTable(
  "moderation_alert_state",
  {
    id: smallint("id").primaryKey().default(1),
    phase: text("phase", { enum: ["idle", "active"] }).notNull().default("idle"),
    generation: integer("generation").notNull().default(0),
    cycleStartedAt: timestamp("cycle_started_at", { withTimezone: true }),
    leaseToken: text("lease_token"),
    leaseGeneration: integer("lease_generation"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("moderation_alert_state_singleton_check", sql`${table.id} = 1`),
    check(
      "moderation_alert_state_phase_check",
      sql`(${table.phase} = 'idle' and ${table.cycleStartedAt} is null) or (${table.phase} = 'active' and ${table.cycleStartedAt} is not null and ${table.generation} >= 1)`
    ),
    check("moderation_alert_state_generation_check", sql`${table.generation} >= 0`),
    check(
      "moderation_alert_state_lease_check",
      sql`(${table.leaseToken} is null and ${table.leaseGeneration} is null and ${table.leaseExpiresAt} is null) or (${table.leaseToken} is not null and char_length(${table.leaseToken}) between 16 and 128 and ${table.leaseGeneration} >= 1 and ${table.leaseExpiresAt} is not null)`
    ),
  ]
);

export const moderationAlertRecipients = pgTable(
  "moderation_alert_recipients",
  {
    generation: integer("generation").notNull(),
    addressHash: text("address_hash").notNull(),
    sendSequence: integer("send_sequence").notNull(),
    templateKind: text("template_kind", { enum: ["initial", "reminder"] }).notNull(),
    claimedCount: integer("claimed_count").notNull(),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }).notNull(),
    consecutiveFailures: smallint("consecutive_failures").notNull().default(0),
    inFlight: boolean("in_flight").notNull(),
    leaseToken: text("lease_token").notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: "moderation_alert_recipients_pk", columns: [table.generation, table.addressHash] }),
    check("moderation_alert_recipients_hash_check", sql`${table.addressHash} ~ '^[0-9a-f]{64}$'`),
    check("moderation_alert_recipients_generation_check", sql`${table.generation} >= 1`),
    check("moderation_alert_recipients_sequence_check", sql`${table.sendSequence} >= 1`),
    check("moderation_alert_recipients_template_check", sql`${table.templateKind} in ('initial', 'reminder')`),
    check("moderation_alert_recipients_count_check", sql`${table.claimedCount} between 1 and 1000000`),
    check("moderation_alert_recipients_failures_check", sql`${table.consecutiveFailures} between 0 and 4`),
    check("moderation_alert_recipients_success_check", sql`${table.lastSuccessAt} is null or ${table.lastSuccessAt} <= ${table.lastAttemptAt}`),
    check("moderation_alert_recipients_token_check", sql`char_length(${table.leaseToken}) between 16 and 128`),
  ]
);

/**
 * Card fonts (migration 0035): an admin's settings for a note typeface, and —
 * for one uploaded from the admin panel (id "u-…") — what the card layout and
 * renderers need; its files are in R2 (features/fonts/server/storage.ts). A
 * shipped font has a row only once its settings change. `messages.font_family`
 * holds the same ids, with no foreign key: shipped fonts have no row.
 */
export const cardFonts = pgTable(
  "card_fonts",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    position: integer("position").notNull().default(0),
    name: text("name"),
    sourceNote: text("source_note"),
    advances: text("advances"),
    sizeFactor: real("size_factor"),
    lineHeight: real("line_height"),
    namePath: text("name_path"),
    nameViewBox: text("name_view_box"),
    engineKey: text("engine_key"),
    webKey: text("web_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("card_fonts_category_check", sql`${table.category} IN ('hand', 'elegant', 'modern', 'decorative')`),
    check(
      "card_fonts_upload_check",
      sql`(${table.id} LIKE 'u-%') = (${table.name} IS NOT NULL AND ${table.advances} IS NOT NULL AND ${table.sizeFactor} IS NOT NULL AND ${table.lineHeight} IS NOT NULL AND ${table.namePath} IS NOT NULL AND ${table.nameViewBox} IS NOT NULL AND ${table.engineKey} IS NOT NULL AND ${table.webKey} IS NOT NULL)`
    ),
  ]
);
