import { and, eq, inArray, isNotNull, isNull, notExists, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  deletedCardTraces,
  appleSignInTokens,
  digitalAccessCodes,
  invitations,
  memoryPdfUnlocks,
  memoryProjects,
  messageLikes,
  messageReports,
  messages,
  mobileSessions,
  notifications,
  physicalOrders,
  tokenLedger,
  tokenPurchaseAllocations,
  tokenPurchaseLots,
  tokenRefunds,
  tokenWallets,
  userBlocks,
  users,
} from "@/lib/db/schema";
import { generatePublicId } from "./lib/identifiers";
import { appleUserId } from "./lib/providerIds";
import type { AdminAuthorizationState } from "@/features/auth/adminAuthorization";
import type { CredentialsUser, GoogleProfile, User } from "./types";

const MAX_GENERATION_ATTEMPTS = 5;

// EPIC 030: after this many consecutive failed credentials sign-ins, the
// account is locked out for LOCKOUT_MINUTES — DB-persisted (see schema.ts's
// failedLoginAttempts/lockedUntil doc comment) so it survives a restart or
// a different serverless instance handling the next request. An expired
// lockout starts a fresh count: the failure after it is attempt 1, never a
// sixth that would re-lock at once — see recordFailedLogin().
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;

export interface UserRepository {
  getById(id: string): Promise<User | null>;
  /**
   * Role, status and deletion of one account — the fields admin
   * authorization is decided on (features/auth/adminAuthorization.ts), read
   * fresh on every admin request. One primary-key lookup; `null` = no row.
   */
  getAuthorizationState(id: string): Promise<AdminAuthorizationState | null>;
  /** Batched lookup — used by the board's tile query to resolve avatars for a page of messages in one round trip instead of N. */
  getByIds(ids: string[]): Promise<User[]>;
  /** Like getByIds, but never returns a deleted account's tombstone row (same `deleted_at IS NULL` rule as isActiveAccount). */
  getActiveByIds(ids: string[]): Promise<User[]>;
  /**
   * Creates the user on first sign-in, or refreshes name/image on every
   * later sign-in. Deliberately never overwrites `role` on an existing
   * row, and always creates a brand-new row with `role: "user"` — see the
   * implementation below and EPIC 035/036 in CLAUDE.md's "Authorization /
   * admin role" section. Every newly-created row is given a publicId
   * immediately.
   */
  upsertFromGoogleProfile(profile: GoogleProfile): Promise<User>;
  /**
   * Sign in with Apple's counterpart to upsertFromGoogleProfile: the row id
   * is `apple:<sub>` (see lib/providerIds.ts), a new row is always
   * role "user", and a later sign-in never touches `role` or `email` — it
   * only fills in `name` when Apple sent one (first consent only). Callers
   * must have run `classifyProviderSignIn` first: a new row needs an email.
   */
  upsertFromAppleProfile(profile: { sub: string; email: string | null; name: string | null }): Promise<User>;
  /**
   * Run before any OAuth sign-in creates a row. `existing`: this provider
   * identity already has an account. `new`: safe to create one.
   * `email-in-use`: a *different* account already has this email — the
   * sign-in is refused, never merged: MINDOT has no verified account-linking
   * flow, and attaching a new provider identity to an account just because
   * the email matches would be an account-takeover path. `email-missing`:
   * a new account can't be created without one.
   */
  classifyProviderSignIn(userId: string, email: string | null): Promise<"existing" | "new" | "email-in-use" | "email-missing">;
  /** Resolves a user by their /u/[publicId] identifier — never by database id or email. Returns null for an unknown or not-yet-assigned id. */
  getByPublicId(publicId: string): Promise<User | null>;
  /** Idempotent: returns the existing publicId, or generates, persists, and returns a new one for a row that predates EPIC 009. */
  ensurePublicId(userId: string): Promise<string>;
  /**
   * Turns the owner's public wall on and records their consent in one
   * UPDATE: `publicWallEnabled = true`, the accepted consent `version` and
   * the database's `now()`. The caller (features/profile/actions.ts) has
   * already checked the session and that `version` is the current
   * PUBLIC_WALL_CONSENT_VERSION. The only way a wall is ever turned on.
   */
  enablePublicWallWithConsent(userId: string, version: string): Promise<User | null>;
  /** Turns the owner's public wall off. Needs no consent and keeps the last one on record — turning it on again asks again. */
  disablePublicWall(userId: string): Promise<User | null>;
  /** EPIC 011: owner-only setting; `description` is already trimmed/length-capped by the caller (features/profile/actions.ts) — this just persists it. `null` clears it. */
  setPublicWallDescription(userId: string, description: string | null): Promise<User | null>;
  /**
   * EPIC 013: every user, for the admin management surface — small volume
   * in practice (see /admin/users), same "no pagination abstraction until
   * it's actually needed" precedent as the moderation/reports/invitations
   * admin lists. Newest first, matching those same lists' convention.
   */
  listAll(): Promise<User[]>;
  /**
   * The real "can't double-suspend / can't race with itself" boundary: an
   * atomic conditional `UPDATE ... WHERE id = ? AND status = 'active'`,
   * same pattern as messageRepository.approve/reject/archive. Returns
   * `null` if the account doesn't exist or is already suspended — the
   * caller (features/users/moderation-actions.ts) doesn't need to
   * distinguish those itself.
   */
  suspend(userId: string, adminId: string, reason: string | null): Promise<User | null>;
  /** The inverse — atomic conditional `UPDATE ... WHERE status = 'suspended'`. Clears `statusReason` to null; see the schema doc comment for why. */
  unsuspend(userId: string, adminId: string): Promise<User | null>;
  /**
   * EPIC 030: the *only* read that ever touches `passwordHash` — a narrow,
   * dedicated shape (never the shared `User` type) so a password hash can
   * never flow into `/admin/users`' listing or anywhere else a plain `User`
   * already reaches a client. Used exclusively by the Credentials
   * provider's `authorize()` in features/auth/auth.ts. Returns `null` for
   * an unknown email or a row with no `passwordHash` set (a Google-only
   * account can never sign in this way, even if its email happened to
   * match). EPIC 036 (email-based admin login): `email` is the lookup key
   * now, not `username` — `username` still exists on the row and is still
   * unique, but it's no longer what a sign-in attempt is looked up by.
   * Caller is responsible for trimming/lowercasing `email` first.
   */
  getCredentialsByEmail(email: string): Promise<CredentialsUser | null>;
  /**
   * Records one failed credentials sign-in at `now`, in a single atomic
   * UPDATE: an expired lockout restarts the count at 1 (and clears
   * `lockedUntil`), otherwise the counter is incremented; reaching
   * MAX_FAILED_LOGIN_ATTEMPTS sets `lockedUntil` LOCKOUT_MINUTES after
   * `now`. An active lockout is never extended. See schema.ts.
   */
  recordFailedLogin(userId: string, now?: Date): Promise<void>;
  /** Resets the failed-attempt counter/lockout on a successful credentials sign-in. */
  recordSuccessfulLogin(userId: string): Promise<void>;
  /**
   * Whether `id` is still a live, non-tombstone account — the one extra
   * read the Auth.js `jwt` callback makes per request, so a session cookie
   * minted before its account was deleted stops authenticating at once.
   */
  isActiveAccount(id: string): Promise<boolean>;
  /** Irreversibly deletes a (non-admin) account — see the implementation's doc comment. */
  deleteAccount(userId: string): Promise<DeleteAccountResult>;
}

export type DeleteAccountResult = { status: "deleted" } | { status: "not-found" } | { status: "admin-account" };

function toUser(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    image: row.image,
    role: row.role,
    publicId: row.publicId,
    publicWallEnabled: row.publicWallEnabled,
    publicWallDescription: row.publicWallDescription,
    publicWallConsentVersion: row.publicWallConsentVersion,
    publicWallConsentAt: row.publicWallConsentAt?.toISOString() ?? null,
    status: row.status,
    statusReason: row.statusReason,
    statusChangedAt: row.statusChangedAt?.toISOString() ?? null,
    statusChangedBy: row.statusChangedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

class DrizzleUserRepository implements UserRepository {
  async getById(id: string): Promise<User | null> {
    const db = getDb();
    const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? toUser(row) : null;
  }

  async getByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) return [];
    const db = getDb();
    const rows = await db.select().from(users).where(inArray(users.id, ids));
    return rows.map(toUser);
  }

  async getActiveByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) return [];
    const db = getDb();
    const rows = await db
      .select()
      .from(users)
      .where(and(inArray(users.id, ids), isNull(users.deletedAt)));
    return rows.map(toUser);
  }

  async upsertFromGoogleProfile(profile: GoogleProfile): Promise<User> {
    const db = getDb();
    const now = new Date();

    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
      try {
        const [row] = await db
          .insert(users)
          .values({
            id: profile.id,
            email: profile.email,
            name: profile.name,
            image: profile.image,
            // EPIC 035: a Google sign-in never grants admin, regardless of
            // email — always "user" on creation, full stop. Admin is a
            // separate, dedicated Credentials identity (see
            // src/lib/db/createAdmin.ts / ADMIN_EMAIL / ADMIN_USERNAME /
            // ADMIN_PASSWORD); ongoing role changes for any account are
            // database-managed (the `role` column directly, or a future
            // admin-management UI), never derived from an email match at
            // sign-in time.
            role: "user",
            publicId: generatePublicId(),
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: users.id,
            // `role` and `publicId` are intentionally absent: on conflict,
            // Postgres leaves both at whatever the existing row already
            // has, exactly like `role` already did before EPIC 009.
            set: { name: profile.name, image: profile.image, updatedAt: now },
          })
          .returning();

        return toUser(row);
      } catch (error) {
        lastError = error; // publicId unique-constraint collision — astronomically unlikely; retry with a fresh one.
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Could not generate a unique public id.");
  }

  async upsertFromAppleProfile(profile: { sub: string; email: string | null; name: string | null }): Promise<User> {
    const db = getDb();
    const id = appleUserId(profile.sub);
    const now = new Date();

    const existing = await this.getById(id);
    if (existing) {
      if (!profile.name || profile.name === existing.name) return existing;
      const [row] = await db.update(users).set({ name: profile.name, updatedAt: now }).where(eq(users.id, id)).returning();
      return toUser(row);
    }
    if (!profile.email) throw new Error("A new Apple account needs an email.");

    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
      try {
        const [row] = await db
          .insert(users)
          .values({
            id,
            email: profile.email,
            name: profile.name,
            image: null,
            // Same rule as Google: a provider sign-in never grants admin.
            role: "user",
            publicId: generatePublicId(),
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        return toUser(row);
      } catch (error) {
        lastError = error;
        // A concurrent first sign-in of the same Apple account won the race.
        const raced = await this.getById(id);
        if (raced) return raced;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Could not create the Apple account.");
  }

  async classifyProviderSignIn(userId: string, email: string | null): Promise<"existing" | "new" | "email-in-use" | "email-missing"> {
    const db = getDb();
    const [own] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (own) return "existing";
    if (!email) return "email-missing";
    const [other] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`)
      .limit(1);
    return other ? "email-in-use" : "new";
  }

  async getByPublicId(publicId: string): Promise<User | null> {
    const db = getDb();
    const [row] = await db.select().from(users).where(eq(users.publicId, publicId)).limit(1);
    return row ? toUser(row) : null;
  }

  async ensurePublicId(userId: string): Promise<string> {
    const db = getDb();
    const existing = await this.getById(userId);
    if (existing?.publicId) return existing.publicId;

    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
      try {
        const [row] = await db
          .update(users)
          .set({ publicId: generatePublicId(), updatedAt: new Date() })
          .where(eq(users.id, userId))
          .returning({ publicId: users.publicId });
        if (row?.publicId) return row.publicId;
      } catch (error) {
        lastError = error; // unique-constraint collision — retry with a fresh one.
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Could not generate a unique public id.");
  }

  async enablePublicWallWithConsent(userId: string, version: string): Promise<User | null> {
    const db = getDb();
    // One statement — the wall and its consent can't be written apart — and
    // one clock: the timestamp is the database's, never the caller's.
    const [row] = await db
      .update(users)
      .set({ publicWallEnabled: true, publicWallConsentVersion: version, publicWallConsentAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .returning();
    return row ? toUser(row) : null;
  }

  async disablePublicWall(userId: string): Promise<User | null> {
    const db = getDb();
    const [row] = await db
      .update(users)
      .set({ publicWallEnabled: false, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return row ? toUser(row) : null;
  }

  async setPublicWallDescription(userId: string, description: string | null): Promise<User | null> {
    const db = getDb();
    const [row] = await db
      .update(users)
      .set({ publicWallDescription: description, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return row ? toUser(row) : null;
  }

  async listAll(): Promise<User[]> {
    const db = getDb();
    // Tombstones (deleted accounts' PII-free stand-ins) aren't users anyone manages.
    const rows = await db.select().from(users).where(isNull(users.deletedAt)).orderBy(users.createdAt);
    return rows.map(toUser);
  }

  async suspend(userId: string, adminId: string, reason: string | null): Promise<User | null> {
    const db = getDb();
    const now = new Date();
    const [row] = await db
      .update(users)
      .set({ status: "suspended", statusReason: reason, statusChangedAt: now, statusChangedBy: adminId, updatedAt: now })
      .where(and(eq(users.id, userId), eq(users.status, "active")))
      .returning();
    return row ? toUser(row) : null;
  }

  async unsuspend(userId: string, adminId: string): Promise<User | null> {
    const db = getDb();
    const now = new Date();
    const [row] = await db
      .update(users)
      .set({ status: "active", statusReason: null, statusChangedAt: now, statusChangedBy: adminId, updatedAt: now })
      .where(and(eq(users.id, userId), eq(users.status, "suspended")))
      .returning();
    return row ? toUser(row) : null;
  }

  async getCredentialsByEmail(email: string): Promise<CredentialsUser | null> {
    const db = getDb();
    const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!row || !row.passwordHash) return null;
    return {
      id: row.id,
      name: row.name,
      role: row.role,
      status: row.status,
      passwordHash: row.passwordHash,
      failedLoginAttempts: row.failedLoginAttempts,
      lockedUntil: row.lockedUntil,
    };
  }

  async recordFailedLogin(userId: string, now: Date = new Date()): Promise<void> {
    const db = getDb();
    // One statement, so concurrent failures serialize on the row lock and
    // each sees the previous one's committed count. Every expression reads
    // the row as it was before this UPDATE.
    const at = sql`${now.toISOString()}::timestamptz`;
    const lockEnd = sql`${new Date(now.getTime() + LOCKOUT_MINUTES * 60_000).toISOString()}::timestamptz`;
    const lockExpired = sql`(${users.lockedUntil} is not null and ${users.lockedUntil} <= ${at})`;
    const lockActive = sql`(${users.lockedUntil} is not null and ${users.lockedUntil} > ${at})`;
    const nextCount = sql`(case when ${lockExpired} then 1 else ${users.failedLoginAttempts} + 1 end)`;
    await db
      .update(users)
      .set({
        failedLoginAttempts: nextCount,
        lockedUntil: sql`case
          when ${lockActive} then ${users.lockedUntil}
          when ${nextCount} >= ${MAX_FAILED_LOGIN_ATTEMPTS} then ${lockEnd}
          else null
        end`,
        updatedAt: now,
      })
      .where(eq(users.id, userId));
  }

  async recordSuccessfulLogin(userId: string): Promise<void> {
    const db = getDb();
    await db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  async getAuthorizationState(id: string): Promise<AdminAuthorizationState | null> {
    const db = getDb();
    const [row] = await db
      .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row ? { role: row.role, status: row.status, deleted: row.deletedAt !== null } : null;
  }

  async isActiveAccount(id: string): Promise<boolean> {
    const db = getDb();
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    return row !== undefined;
  }

  /**
   * Account deletion — one transaction, so it either fully happens or not
   * at all. Like tokenRepository.consumeForMemoryPdfUnlock, this is a
   * deliberate cross-table write: atomicity across every table that
   * references `users.id` can't be split over per-feature repositories.
   *
   * The deleted user's own row is removed physically — its id is their
   * Google `sub`, itself a stable personal identifier, and keeping it would
   * let the same Google account "revive" the old row on its next sign-in
   * (upsertFromGoogleProfile upserts on id). Records that must outlive the
   * account are re-pointed to fresh, random-id *tombstone* rows carrying
   * no personal data (`deletedAt` set, no email/name/image/publicId), so
   * every foreign key stays valid without keeping anything identifying.
   * There are TWO tombstones, never one (tombstone split, migration 0031):
   * the CONTENT tombstone (cards, reports filed or reviewed, other audit
   * columns) and the RECORDS tombstone (everything purchased or accounted:
   * ledger, wallet, lots, allocations, refunds, orders, unlocks, access
   * codes, retained memory projects). No row of one kind points at the
   * other, and a retained project made for the account's own card has its
   * message_id cleared — otherwise project → card would join them:
   *
   *   DELETED
   *     - users row (email, name, image, publicId, wall settings)
   *     - notifications they received
   *     - their stored (encrypted) Apple refresh tokens, every client (web
   *       and iOS) — the web one revoked at Apple *before* this transaction
   *       by deleteUserAccount
   *     - their mobile app sessions (refresh-token hashes) — signs out every
   *       device
   *     - user blocks in both directions (their own block list, and blocks
   *       of them — their content is anonymized, so those can't apply anymore)
   *     - their likes (like counts decremented to stay consistent)
   *     - never-published messages (pending/rejected) nobody else references
   *     - memory projects with no order, unlock, or access code
   *   ANONYMIZED (re-pointed to the content or records tombstone, as above)
   *     - published/archived messages, and any message something else still
   *       references: author name → "anonymous", isAnonymous, off the
   *       personal wall, pending edits dropped. Approved placement is
   *       permanent and other people's keepsakes/orders reference these
   *       rows, so they stay on the board, unattributed.
   *     - memory projects that have an order, unlock, or redeemed code
   *     - physical_orders, token_ledger, token_wallets, memory_pdf_unlocks,
   *       digital_access_codes.redeemed_by — purchase/accounting records
   *       (no personal data of their own). A remaining token balance stays
   *       with the tombstone, unspendable.
   *     - reports they filed (moderation history about someone else's content)
   *
   * TODO(legal): whether retained purchase/ledger/order records meet (or
   * must be limited to) specific statutory retention periods is a legal
   * question — the privacy policy's deletion/retention wording needs
   * professional review against this behavior before launch.
   *
   * Admin accounts are refused: the admin identity is provisioned
   * out-of-band (db:create-admin), not self-service.
   *
   * Every FK to users.id is handled below; a reference added later without
   * updating this method makes the final DELETE fail, rolling everything
   * back — never a partial deletion.
   */
  async deleteAccount(userId: string): Promise<DeleteAccountResult> {
    const db = getDb();
    return db.transaction(async (tx) => {
      // Lock the row: a concurrent second deletion waits, then finds nothing.
      const [account] = await tx
        .select({ id: users.id, role: users.role, email: users.email })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .for("update");
      if (!account) return { status: "not-found" as const };
      if (account.role === "admin") return { status: "admin-account" as const };

      const now = new Date();
      // Two unrelated tombstones, never one: what the person wrote (cards,
      // reports they filed) and what they bought (purchase/ledger/order
      // records, which must be kept) must not share an id, or "these
      // anonymous cards" and "this Shopier order" could be joined. Random,
      // independent ids; the timestamps are cut to the UTC day so the two
      // rows don't carry the same instant either. Both are inserted here, in
      // this top-level transaction, which is what token_ledger's guard
      // triggers (migration 0022) look for. No column on either row, and no
      // column on any row pointing at one, refers to the other.
      const contentTombstoneId = `deleted_${crypto.randomUUID()}`;
      const recordsTombstoneId = `deleted_${crypto.randomUUID()}`;
      const tombstoneDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      for (const id of [contentTombstoneId, recordsTombstoneId]) {
        await tx.insert(users).values({
          id,
          // email is NOT NULL UNIQUE; `.invalid` is a reserved, never-routable TLD.
          email: `${id}@deleted.invalid`,
          role: "user",
          deletedAt: tombstoneDay,
          createdAt: tombstoneDay,
          updatedAt: tombstoneDay,
        });
      }

      // Security pack 2b: cut the invitation trail before anything is
      // anonymized or deleted. An invitation's recipient_email is who it was
      // sent to — usually the very person who then wrote with it — so a card
      // that kept its invitation_id could be traced back to that address.
      // Clear the address on every invitation this account wrote with or
      // that was sent to its email; the cards themselves drop invitation_id
      // in the anonymizing UPDATE below. (Run first so the invitations of
      // cards deleted below are covered too.)
      await tx
        .update(invitations)
        .set({ recipientEmail: null })
        .where(
          or(
            inArray(
              invitations.id,
              tx
                .select({ id: messages.invitationId })
                .from(messages)
                .where(and(eq(messages.authorId, userId), isNotNull(messages.invitationId)))
            ),
            sql`lower(${invitations.recipientEmail}) = lower(${account.email})`
          )
        );

      // The 90-day trail of cards this account deleted goes with the account.
      await tx.delete(deletedCardTraces).where(eq(deletedCardTraces.userId, userId));
      await tx.delete(notifications).where(eq(notifications.recipientUserId, userId));
      // Every client's row (web and iOS) — no per-client filter on purpose.
      await tx.delete(appleSignInTokens).where(eq(appleSignInTokens.userId, userId));
      await tx.delete(mobileSessions).where(eq(mobileSessions.userId, userId));
      await tx.delete(userBlocks).where(or(eq(userBlocks.blockerUserId, userId), eq(userBlocks.blockedUserId, userId)));

      await tx
        .update(messages)
        .set({ likeCount: sql`greatest(${messages.likeCount} - 1, 0)` })
        .where(
          inArray(messages.id, tx.select({ id: messageLikes.messageId }).from(messageLikes).where(eq(messageLikes.userId, userId)))
        );
      await tx.delete(messageLikes).where(eq(messageLikes.userId, userId));

      await tx
        .delete(messages)
        .where(
          and(
            eq(messages.authorId, userId),
            inArray(messages.status, ["pending", "rejected"]),
            notExists(tx.select({ id: memoryProjects.id }).from(memoryProjects).where(eq(memoryProjects.messageId, messages.id))),
            notExists(tx.select({ id: messageReports.id }).from(messageReports).where(eq(messageReports.messageId, messages.id))),
            notExists(tx.select({ id: messageLikes.id }).from(messageLikes).where(eq(messageLikes.messageId, messages.id))),
            notExists(tx.select({ id: notifications.id }).from(notifications).where(eq(notifications.messageId, messages.id)))
          )
        );
      await tx
        .update(messages)
        .set({
          authorId: contentTombstoneId,
          authorName: "anonymous",
          isAnonymous: true,
          showOnPersonalWall: false,
          invitationId: null,
          pendingContent: null,
          pendingTemplateId: null,
          revisionSubmittedAt: null,
          revisionRejectionReason: null,
          updatedAt: now,
        })
        .where(eq(messages.authorId, userId));

      await tx
        .delete(memoryProjects)
        .where(
          and(
            eq(memoryProjects.createdBy, userId),
            notExists(tx.select({ id: physicalOrders.id }).from(physicalOrders).where(eq(physicalOrders.memoryProjectId, memoryProjects.id))),
            notExists(tx.select({ id: memoryPdfUnlocks.id }).from(memoryPdfUnlocks).where(eq(memoryPdfUnlocks.memoryProjectId, memoryProjects.id))),
            notExists(
              tx.select({ id: digitalAccessCodes.id }).from(digitalAccessCodes).where(eq(digitalAccessCodes.memoryProjectId, memoryProjects.id))
            )
          )
        );
      // Cut the card link of the retained projects that were made for the
      // account's OWN cards (migration 0031 allows NULL): otherwise
      // project.created_by (records tombstone) → project.message_id →
      // message.author_id (content tombstone) joins the two. Projects made
      // for someone else's card keep their link — that card isn't this
      // person's. The cards were re-pointed to the (brand new, so only this
      // account's) content tombstone above, hence the lookup through it.
      await tx
        .update(memoryProjects)
        .set({ messageId: null })
        .where(
          and(
            eq(memoryProjects.createdBy, userId),
            inArray(memoryProjects.messageId, tx.select({ id: messages.id }).from(messages).where(eq(messages.authorId, contentTombstoneId)))
          )
        );
      await tx.update(memoryProjects).set({ createdBy: recordsTombstoneId, updatedAt: now }).where(eq(memoryProjects.createdBy, userId));
      await tx.update(physicalOrders).set({ createdBy: recordsTombstoneId }).where(eq(physicalOrders.createdBy, userId));
      await tx.update(digitalAccessCodes).set({ redeemedBy: recordsTombstoneId }).where(eq(digitalAccessCodes.redeemedBy, userId));
      await tx.update(memoryPdfUnlocks).set({ userId: recordsTombstoneId }).where(eq(memoryPdfUnlocks.userId, userId));
      // Refund accounting rows retain their audit trail but must not block account deletion.
      await tx.update(tokenPurchaseLots).set({ userId: recordsTombstoneId }).where(eq(tokenPurchaseLots.userId, userId));
      await tx.update(tokenPurchaseAllocations).set({ userId: recordsTombstoneId }).where(eq(tokenPurchaseAllocations.userId, userId));
      await tx.update(tokenRefunds).set({ userId: recordsTombstoneId }).where(eq(tokenRefunds.userId, userId));
      await tx.update(tokenRefunds).set({ createdBy: recordsTombstoneId }).where(eq(tokenRefunds.createdBy, userId));
      await tx.update(tokenWallets).set({ userId: recordsTombstoneId, updatedAt: now }).where(eq(tokenWallets.userId, userId));
      // token_ledger's guard triggers (migration 0022) accept only this re-pointing, only to a
      // tombstone inserted by this same top-level transaction (above, never in a savepoint), and —
      // checked at COMMIT — only if the user row is gone by then (the DELETE at the end).
      await tx.update(tokenLedger).set({ userId: recordsTombstoneId }).where(eq(tokenLedger.userId, userId));
      await tx.update(messageReports).set({ reporterId: contentTombstoneId }).where(eq(messageReports.reporterId, userId));

      // Admin-only audit columns — a non-admin is never referenced here
      // today, but re-pointing (not skipping) keeps the final DELETE valid.
      await tx.update(tokenLedger).set({ createdBy: recordsTombstoneId }).where(eq(tokenLedger.createdBy, userId));
      await tx.update(messageReports).set({ reviewedBy: contentTombstoneId }).where(eq(messageReports.reviewedBy, userId));
      await tx.update(messages).set({ moderatedBy: contentTombstoneId }).where(eq(messages.moderatedBy, userId));
      await tx.update(messages).set({ revisionReviewedBy: contentTombstoneId }).where(eq(messages.revisionReviewedBy, userId));
      await tx.update(invitations).set({ createdBy: contentTombstoneId }).where(eq(invitations.createdBy, userId));
      await tx.update(users).set({ statusChangedBy: contentTombstoneId }).where(eq(users.statusChangedBy, userId));

      await tx.delete(users).where(eq(users.id, userId));
      return { status: "deleted" as const };
    });
  }
}

export const userRepository: UserRepository = new DrizzleUserRepository();
