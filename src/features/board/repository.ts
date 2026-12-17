import { blockRepository } from "@/features/blocks/repository";
import { messageRepository } from "@/features/messages/repository";
import { userRepository } from "@/features/users/repository";
import { templateIdsForCategory } from "@/features/notes/config/templates";
import type { BoardSearchFilters, BoardTile, BoardTileAuthor, BoardTileMessage, BoardTimeRange, PublicMessageDetail } from "./types";

/**
 * EPIC 021: caps board discovery results the same way every other
 * "small, admin- or user-facing, no pagination" list in this codebase
 * already does (see `getPrivateArchive`/`getMemoryLibrary`'s own 60-row
 * cap) — a known, documented limit, not a silent truncation.
 */
const SEARCH_RESULT_LIMIT = 60;

/**
 * The public board's only read path. Goes through
 * `messageRepository.listApprovedByTile`, which filters to `status =
 * "approved"` at the query level — pending and rejected messages are never
 * fetched here, let alone returned. Author display data is resolved
 * separately and only for non-anonymous messages (batched, one lookup for
 * the whole tile) — an anonymous message's `authorId` is never used to
 * fetch anything, so its author's identity never enters this function's
 * output at all. Maps down to the narrow `BoardTile*` contract before the
 * data ever reaches a route handler or component.
 */
export async function getTile(x: number, y: number, range?: BoardTimeRange, viewerId?: string): Promise<BoardTile> {
  const excludeNamedAuthorIds = viewerId ? await blockRepository.listBlockedIds(viewerId) : undefined;
  const approved = await messageRepository.listApprovedByTile(x, y, range, { excludeNamedAuthorIds });
  const placed = approved.filter(
    (message) => message.positionX !== null && message.positionY !== null && message.rotation !== null
  );

  const namedAuthorIds = [...new Set(placed.filter((m) => !m.isAnonymous).map((m) => m.authorId))];
  const authors = namedAuthorIds.length > 0 ? await userRepository.getByIds(namedAuthorIds) : [];
  const imageByUserId = new Map(authors.map((author) => [author.id, author.image]));
  // Security pack 2b: the viewer's own likes, for their private view only.
  const likedIds = viewerId
    ? new Set(await messageRepository.listLikedMessageIds(viewerId, placed.map((m) => m.id)))
    : null;

  const messages: BoardTileMessage[] = placed.map((message) => {
    const author: BoardTileAuthor | null = message.isAnonymous
      ? null
      : { displayName: message.authorName, image: imageByUserId.get(message.authorId) ?? null };

    return {
      id: message.id,
      content: message.content,
      templateId: message.templateId,
      fontFamily: message.fontFamily,
      textAlign: message.textAlign,
      isQuote: message.isQuote,
      showDate: message.showDate,
      quoteAuthor: message.quoteAuthor,
      position: { x: message.positionX as number, y: message.positionY as number },
      rotation: message.rotation as number,
      language: message.language,
      createdAt: message.createdAt,
      author,
      likeCount: message.likeCount,
      ...(likedIds ? { likedByViewer: likedIds.has(message.id) } : {}),
    };
  });

  return { x, y, messages };
}

/**
 * A single message's public detail, by id — `null` unless it exists, is
 * `status = "approved"`, and has a placement. Used by features/memories to
 * load "the actual approved message" for a preservation flow; never
 * returns anything for a pending/rejected message, so a memory project can
 * never be started from one. Same anonymous-author guarantee as `getTile`:
 * an anonymous message's `authorId` is never looked up.
 */
export async function getPublicMessageById(id: string): Promise<PublicMessageDetail | null> {
  const message = await messageRepository.getById(id);
  if (
    !message ||
    message.status !== "approved" ||
    message.tileX === null ||
    message.tileY === null ||
    message.positionX === null ||
    message.positionY === null ||
    message.rotation === null
  ) {
    return null;
  }

  const author: BoardTileAuthor | null = message.isAnonymous
    ? null
    : {
        displayName: message.authorName,
        image: (await userRepository.getById(message.authorId))?.image ?? null,
      };

  return {
    id: message.id,
    content: message.content,
    templateId: message.templateId,
    fontFamily: message.fontFamily,
    textAlign: message.textAlign,
    isQuote: message.isQuote,
    showDate: message.showDate,
    quoteAuthor: message.quoteAuthor,
    position: { x: message.positionX, y: message.positionY },
    rotation: message.rotation,
    language: message.language,
    createdAt: message.createdAt,
    author,
    likeCount: message.likeCount,
    tileX: message.tileX,
    tileY: message.tileY,
  };
}

/**
 * EPIC 021: board discovery's only read path — a keyword and/or date-range
 * search across every tile (unlike `getTile`, which is scoped to one).
 * Goes through the exact same `status = "approved"` gate and the same
 * "never fetch an anonymous message's author" guarantee as `getTile`
 * above; the only new thing is that `messageRepository.searchApproved`
 * isn't scoped to a single (tileX, tileY) pair. Refuses an all-empty
 * filter (`{}`) rather than silently returning "the most recent N
 * approved messages" — this stays a discovery/filter feature, never a
 * second, unbounded way to browse the whole board outside the tile
 * system (see CLAUDE.md's "Scaling principles": the board is
 * spatially-partitioned by tile, never "load everything").
 *
 * EPIC "Paylaşılan Kartlarda Gelişmiş Filtreleme": `filters.category` is
 * the new third filter, subject to the exact same "at least one filter
 * required" rule — a real category (anything but the caller simply
 * omitting it, which means "no category restriction") counts just like a
 * non-empty keyword or date bound does. Resolved to a concrete template
 * id list via `templateIdsForCategory` right here (not earlier, not by
 * the caller) — `messageRepository.searchApproved` only ever deals in
 * plain template ids, never `NoteTemplateCategory` itself; see
 * `BoardSearchFilters`'s own doc comment in ./types.ts for why.
 *
 * EPIC — Duvar Filtreleme: Dil Tercihi — `filters.language` is the fourth
 * filter, same "at least one filter required" rule. Passed straight
 * through as a one-element array to `messageRepository.searchApproved`'s
 * `languages` — `message.language` is already the exact source-of-truth
 * value stored at submission time, so there's no resolution step here
 * the way `category` needs (no code→id mapping to do).
 */
export async function searchPublicMessages(filters: BoardSearchFilters, viewerId?: string): Promise<PublicMessageDetail[]> {
  if (!filters.keyword && !filters.from && !filters.to && !filters.category && !filters.language) return [];

  const excludeNamedAuthorIds = viewerId ? await blockRepository.listBlockedIds(viewerId) : undefined;
  const templateIds = filters.category ? templateIdsForCategory(filters.category) : undefined;
  const languages = filters.language ? [filters.language] : undefined;
  const matches = await messageRepository.searchApproved({
    keyword: filters.keyword,
    from: filters.from,
    to: filters.to,
    templateIds,
    languages,
    excludeNamedAuthorIds,
    limit: SEARCH_RESULT_LIMIT,
  });
  const placed = matches.filter(
    (message): message is typeof message & { tileX: number; tileY: number; positionX: number; positionY: number; rotation: number } =>
      message.tileX !== null && message.tileY !== null && message.positionX !== null && message.positionY !== null && message.rotation !== null
  );

  const namedAuthorIds = [...new Set(placed.filter((m) => !m.isAnonymous).map((m) => m.authorId))];
  const authors = namedAuthorIds.length > 0 ? await userRepository.getByIds(namedAuthorIds) : [];
  const imageByUserId = new Map(authors.map((author) => [author.id, author.image]));

  return placed.map((message) => {
    const author: BoardTileAuthor | null = message.isAnonymous
      ? null
      : { displayName: message.authorName, image: imageByUserId.get(message.authorId) ?? null };

    return {
      id: message.id,
      content: message.content,
      templateId: message.templateId,
      fontFamily: message.fontFamily,
      textAlign: message.textAlign,
      isQuote: message.isQuote,
      showDate: message.showDate,
      quoteAuthor: message.quoteAuthor,
      position: { x: message.positionX, y: message.positionY },
      rotation: message.rotation,
      language: message.language,
      createdAt: message.createdAt,
      author,
      likeCount: message.likeCount,
      tileX: message.tileX,
      tileY: message.tileY,
    };
  });
}

/**
 * User blocking for direct-URL note pages (/share/[id], /memory/[id]):
 * whether `viewerId` has blocked the author of this *named* message. Always
 * false for an anonymous message — its author is never looked up, same
 * guarantee as `getTile`.
 */
export async function isMessageAuthorBlockedBy(messageId: string, viewerId: string): Promise<boolean> {
  const message = await messageRepository.getById(messageId);
  if (!message || message.isAnonymous) return false;
  return blockRepository.isBlocked(viewerId, message.authorId);
}

/**
 * For surfaces rendered once for everyone (the ISR homepage): which of these
 * message ids the viewer must not see — named notes by authors they've
 * blocked. The viewer hides them client-side after a private, uncached
 * request; anonymous notes are never included.
 */
export async function listHiddenMessageIds(messageIds: string[], viewerId: string): Promise<string[]> {
  if (messageIds.length === 0) return [];
  const blockedIds = new Set(await blockRepository.listBlockedIds(viewerId));
  if (blockedIds.size === 0) return [];
  const found = await Promise.all(messageIds.map((id) => messageRepository.getById(id)));
  return found
    .filter((message): message is NonNullable<typeof message> => message !== null && !message.isAnonymous && blockedIds.has(message.authorId))
    .map((message) => message.id);
}
