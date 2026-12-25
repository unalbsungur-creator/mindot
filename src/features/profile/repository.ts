import { messagePlacementPoint } from "@/features/board/lib/worldGeometry";
import { blockRepository } from "@/features/blocks/repository";
import { getPublicMessageById } from "@/features/board/repository";
import {
  digitalAccessCodeRepository,
  memoryRepository,
  physicalOrderRepository,
} from "@/features/memories/repository";
import { messageRepository } from "@/features/messages/repository";
import type { Message, MessageStatus } from "@/features/messages/types";
import type { MemoryProject } from "@/features/memories/types";
import { userRepository } from "@/features/users/repository";
import type { User } from "@/features/users/types";
import { isPublicWallEligible } from "./lib/wallConsent";
import type {
  ArchiveMessage,
  ArchiveMessageState,
  ArchivePage,
  CardKeepsake,
  PersonalWallNote,
  PublicProfile,
  PublicWallResult,
  SavedCard,
  TimeRange,
} from "./types";

const PERSONAL_WALL_LIMIT = 60;
const STATE_BY_STATUS: Record<MessageStatus, ArchiveMessageState> = {
  pending: "pending",
  approved: "published",
  archived: "hidden",
  rejected: "not_published",
};
const STATUS_BY_STATE: Record<ArchiveMessageState, MessageStatus> = {
  pending: "pending",
  published: "approved",
  hidden: "archived",
  not_published: "rejected",
};
const ARCHIVE_LIMIT = 60;

function toPersonalWallNote(message: Message): PersonalWallNote {
  return {
    id: message.id,
    content: message.content,
    templateId: message.templateId,
    fontFamily: message.fontFamily,
    textAlign: message.textAlign,
    isQuote: message.isQuote,
    showDate: message.showDate,
    quoteAuthor: message.quoteAuthor,
    rotation: message.rotation ?? 0,
    language: message.language,
    createdAt: message.createdAt,
  };
}

/**
 * The personal wall's only read path — mirrors board/repository.ts's
 * getTile/getPublicMessageById exactly: privacy filtering happens in the
 * query itself (`messageRepository.listPublicByAuthor`), never by
 * fetching everything and hiding rows in the client. Used by both `/me`
 * (the owner's own preview) and `/u/[publicId]` (the public page) — same
 * function, same guarantee, so there's only one place this rule can drift.
 * Returns `null` for an unknown/unassigned publicId so callers can 404.
 *
 * EPIC 024: `page` is optional and additive — every existing caller that
 * omits it (the `/me` preview, the share-card/OG-image routes below) keeps
 * getting exactly the first `PERSONAL_WALL_LIMIT` notes it always has,
 * unchanged. Only `getPublicWall`'s actual page-render path passes it.
 */
export async function getPersonalWallByUserId(
  userId: string,
  range?: TimeRange,
  page?: { limit: number; offset: number }
): Promise<PersonalWallNote[]> {
  const messages = await messageRepository.listPublicByAuthor(userId, {
    range,
    limit: page?.limit ?? PERSONAL_WALL_LIMIT,
    offset: page?.offset ?? 0,
  });
  return messages.map(toPersonalWallNote);
}

/**
 * The public, stranger-facing read for /u/[publicId] and its share/OG
 * routes — keeps three states distinct rather than collapsing them into
 * `null`/empty (see PublicWallResult). Critically, a disabled wall never
 * reaches `getPersonalWallByUserId` at all: the message query simply never
 * runs, at this layer, not filtered out afterward — see "Personal wall
 * visibility" in CLAUDE.md.
 *
 * EPIC 024: `page` is optional and additive, same as `getPersonalWallByUserId`
 * above — `generateMetadata` and the wall-share-card route both call this
 * with no `page`, getting the same first-`PERSONAL_WALL_LIMIT`-notes
 * behavior they always have. `total` is always computed (one cheap extra
 * count query) regardless of whether the caller paginates, so the return
 * shape never has to vary by caller.
 */
export async function getPublicWall(
  publicId: string,
  range?: TimeRange,
  page?: { limit: number; offset: number },
  viewerId?: string
): Promise<PublicWallResult> {
  const gate = await resolvePublicWallOwner(publicId, viewerId);
  if (gate.status !== "ok") return gate;
  const { user, profile } = gate;

  const [notes, total] = await Promise.all([
    getPersonalWallByUserId(user.id, range, page),
    messageRepository.countPublicByAuthorInRange(user.id, range),
  ]);
  return { status: "ok", profile, description: user.publicWallDescription, notes, total };
}

/**
 * Who owns a public wall, and whether a stranger may see it — the one gate
 * `getPublicWall` and `getPublicWallShareNotes` share, so the wall page and
 * the wall share image can never disagree. Every non-"ok" answer returns
 * before any message query runs.
 */
async function resolvePublicWallOwner(
  publicId: string,
  viewerId?: string
): Promise<Exclude<PublicWallResult, { status: "ok" }> | { status: "ok"; user: User; profile: PublicProfile }> {
  const user = await userRepository.getByPublicId(publicId);
  if (!user) return { status: "not-found" };

  const profile = { publicId: user.publicId ?? publicId, displayName: user.name ?? "MINDOT", image: user.image };
  // User blocking: checked before anything else about the wall, and — like
  // "disabled" — before any message query runs. Only for a signed-in viewer
  // (share cards and OG images pass none and stay the public view).
  if (viewerId && viewerId !== user.id && (await blockRepository.isBlocked(viewerId, user.id))) {
    return { status: "blocked", profile };
  }
  // Turned on AND consented to under the current text — a wall enabled
  // before consent existed, or under an older consent version, reads as
  // "disabled" here, so the page, its metadata, the wall share image and
  // its OG image all close together (see lib/wallConsent.ts).
  if (!isPublicWallEligible(user)) return { status: "disabled", profile };
  return { status: "ok", user, profile };
}

/**
 * The wall share image's default cards: the newest `limit` cards the public
 * wall shows (newest first), behind exactly the same gate as
 * `getPublicWall` (unknown → "not-found", not public or not consented →
 * "disabled"; no viewer, so never "blocked" — the image is the public
 * view). Not paged through the wall's oldest-first 60, so a wall with more
 * cards than that still shares its latest ones.
 */
export async function getPublicWallShareNotes(
  publicId: string,
  limit: number
): Promise<Exclude<PublicWallResult, { status: "ok" | "blocked" }> | { status: "ok"; profile: PublicProfile; notes: PersonalWallNote[] }> {
  const gate = await resolvePublicWallOwner(publicId);
  // Without a viewer the gate never answers "blocked"; mapped to "disabled" only to keep the type closed.
  if (gate.status === "blocked") return { status: "disabled", profile: gate.profile };
  if (gate.status !== "ok") return gate;
  const messages = await messageRepository.listNewestPublicByAuthor(gate.user.id, limit);
  return { status: "ok", profile: gate.profile, notes: messages.map(toPersonalWallNote) };
}

/**
 * The authenticated owner's private archive — every status, own eyes
 * only. The caller is responsible for having already verified the
 * session belongs to `userId` (every page/action in features/profile
 * does this the same way every other authenticated feature does).
 *
 * EPIC 024: `page` is optional — omitting it preserves the exact previous
 * behavior (the first `ARCHIVE_LIMIT` messages, no total). `ARCHIVE_LIMIT`
 * is now a page *size*, not a ceiling: `/me/archive` always passes `page`
 * and reads `total` to compute how many pages exist.
 *
 * `keyword` (own-archive search): forwarded as-is to both `listByAuthor`
 * and `countByAuthorInRange` so a search's `total`/pagination always
 * matches its own filtered results — `userId` here is always the
 * server-verified session id the caller already resolved (see this
 * function's own doc comment above), never anything URL/client-supplied,
 * so a keyword can only ever search that one user's own messages.
 */
export async function getPrivateArchive(
  userId: string,
  range?: TimeRange,
  page?: { limit: number; offset: number },
  keyword?: string,
  state?: ArchiveMessageState
): Promise<ArchivePage> {
  const status = state ? STATUS_BY_STATE[state] : undefined;
  // Sequential, not Promise.all: independent single-row-set queries on one
  // user's own data — negligible latency difference either way, and
  // sequential avoids any risk of connection-pool contention on whatever
  // Postgres-compatible backend this runs against.
  const messages = await messageRepository.listByAuthor(userId, {
    range,
    limit: page?.limit ?? ARCHIVE_LIMIT,
    offset: page?.offset ?? 0,
    keyword,
    status,
  });
  const total = await messageRepository.countByAuthorInRange(userId, range, keyword, status);
  const keepsakes = await listKeepsakes(await memoryRepository.listByCreator(userId));

  const items: ArchiveMessage[] = messages.map((message) => ({
    id: message.id,
    content: message.content,
    templateId: message.templateId,
    fontFamily: message.fontFamily,
    textAlign: message.textAlign,
    isQuote: message.isQuote,
    showDate: message.showDate,
    quoteAuthor: message.quoteAuthor,
    language: message.language,
    isAnonymous: message.isAnonymous,
    createdAt: message.createdAt,
    state: STATE_BY_STATUS[message.status],
    keepsakes: keepsakes.get(message.id) ?? [],
    tile: message.tileX !== null && message.tileY !== null ? { x: message.tileX, y: message.tileY } : null,
    boardPoint: messagePlacementPoint(
      message.tileX !== null && message.tileY !== null ? { x: message.tileX, y: message.tileY } : null,
      message.positionX !== null && message.positionY !== null ? { x: message.positionX, y: message.positionY } : null
    ),
    showOnPersonalWall: message.showOnPersonalWall,
    pendingContent: message.pendingContent,
    revisionRejectionReason: message.revisionRejectionReason,
  }));

  return { items, total };
}

/**
 * The user's digital-frame and physical-gift projects, grouped by card. A
 * personal PDF needs no entry here: its button finds its own project on
 * click (memories/actions.ts `openCardPdf`). Sequential per project, like the
 * other small single-user reads above.
 */
async function listKeepsakes(projects: MemoryProject[]): Promise<Map<string, CardKeepsake[]>> {
  const byMessageId = new Map<string, CardKeepsake[]>();
  for (const project of projects) {
    if (!project.messageId) continue;
    const list = byMessageId.get(project.messageId) ?? [];
    byMessageId.set(project.messageId, list);
    if (project.outputType === "personal_pdf") continue;
    const granted =
      project.outputType === "digital_frame" && (await digitalAccessCodeRepository.hasRedeemedCodeForProject(project.id));
    const order =
      project.outputType === "physical_gift" ? await physicalOrderRepository.getByMemoryProjectId(project.id) : null;
    list.push({
      projectId: project.id,
      outputType: project.outputType,
      granted,
      physicalOrder: order ? { orderNumber: order.orderNumber, status: order.status } : null,
    });
  }
  return byMessageId;
}

/**
 * Cards other people wrote that this user made a memory project for — kept
 * reachable (with anything already paid for) under the user's own cards.
 */
export async function getSavedCards(userId: string): Promise<SavedCard[]> {
  const keepsakes = await listKeepsakes(await memoryRepository.listByCreator(userId));
  const cards: SavedCard[] = [];
  for (const [messageId, list] of keepsakes) {
    const stored = await messageRepository.getById(messageId);
    if (!stored || stored.authorId === userId) continue;
    const message = await getPublicMessageById(messageId);
    cards.push({
      messageId,
      note: message
        ? {
            content: message.content,
            templateId: message.templateId,
            fontFamily: message.fontFamily,
            textAlign: message.textAlign ?? "auto",
            isQuote: message.isQuote ?? false,
            quoteAuthor: message.quoteAuthor ?? null,
            language: message.language,
          }
        : null,
      keepsakes: list,
    });
  }
  return cards;
}
