import type { NoteTextAlign, NoteTextFontFamily } from "@/features/notes/types";

/**
 * The public-facing identity behind a personal wall — deliberately narrow,
 * the same philosophy as BoardTileAuthor: no id, no email, no role,
 * nothing beyond what's needed to render the wall's header.
 */
export interface PublicProfile {
  publicId: string;
  displayName: string;
  image: string | null;
}

/**
 * One note on a personal wall. No `position`/`tileX`/`tileY` — unlike
 * BoardTileMessage, a personal wall isn't spatial (a user's own approved
 * messages are scattered across the *global* board's tiles wherever the
 * spiral placement happened to put them, not colocated with each other),
 * so it renders in a plain flow layout instead. `rotation` is still the
 * one carried over from board placement, purely for the same handwritten
 * visual personality — see "Personal wall architecture" in CLAUDE.md.
 */
export interface PersonalWallNote {
  id: string;
  content: string;
  templateId: string;
  /** EPIC — Kart Yazı Tipi Seçenekleri: the writer's own text typeface — rendering metadata, same privacy tier as `templateId`. */
  fontFamily: NoteTextFontFamily;
  textAlign: NoteTextAlign;
  /** MB-01: public card content, like the text itself — see messages/lib/quoteAttribution.ts. */
  isQuote: boolean;
  showDate: boolean;
  quoteAuthor: string | null;
  rotation: number;
  language: string;
  createdAt: string;
}

/**
 * EPIC 011: the three states a visit to /u/[publicId] can land in, kept
 * distinct at the data level (not collapsed into `null`/empty) so the UI
 * can't accidentally conflate "doesn't exist" with "exists but private" —
 * see "Personal wall visibility" in CLAUDE.md.
 *
 * "not-found": no user has this publicId. No profile, nothing else.
 * "disabled": the user exists but has publicWallEnabled = false. Only the
 * narrow profile identity is resolved — messages are never queried for
 * this case, at the repository level, not just filtered afterward.
 * "ok": the wall is enabled; `notes` may still be empty (a distinct empty
 * state from "disabled" — see PublicWallContent).
 *
 * EPIC 024: `total` is the count of every wall-eligible message matching
 * the current (optional) date range, independent of `notes.length` (which
 * reflects only the current page) — always computed when status is "ok",
 * even by callers that don't paginate (e.g. the share-card/OG-image/
 * metadata call sites), since it's one cheap extra count query and keeping
 * the shape uniform avoids a second, conditional variant of this type.
 */
export type PublicWallResult =
  | { status: "not-found" }
  | { status: "disabled"; profile: PublicProfile }
  // The signed-in viewer has blocked this wall's owner — only ever returned
  // when a viewer id is passed; the wall's notes are never queried.
  | { status: "blocked"; profile: PublicProfile }
  | { status: "ok"; profile: PublicProfile; description: string | null; notes: PersonalWallNote[]; total: number };

export type ArchiveMessageState = "pending" | "published" | "not_published";

/**
 * One message in the owner's own private archive — every status, for
 * their eyes only. Deliberately doesn't expose moderation internals (AI
 * categories/reason/confidence, moderatedBy) — `state` is the only signal
 * a user sees for why something isn't live yet.
 */
export interface ArchiveMessage {
  id: string;
  content: string;
  templateId: string;
  /** EPIC — Kart Yazı Tipi Seçenekleri: the writer's own text typeface — rendering metadata, same privacy tier as `templateId`. */
  fontFamily: NoteTextFontFamily;
  textAlign: NoteTextAlign;
  /** MB-01: the live attribution (a pending revision's proposal is not shown). */
  isQuote: boolean;
  showDate: boolean;
  quoteAuthor: string | null;
  language: string;
  isAnonymous: boolean;
  createdAt: string;
  state: ArchiveMessageState;
  /** Set when this same user already started a Memory Project for this message. */
  memoryProjectId: string | null;
  /** EPIC 011: this message's own personal-wall curation flag — only meaningful (and only ever toggleable) when `state === "published"` and `isAnonymous === false`. */
  showOnPersonalWall: boolean;
  /** Board tile coordinates, for a "view on board" deep link — only present once published. */
  tile: { x: number; y: number } | null;
  /** This message's exact world-space board point (tile + normalized in-tile position, via `messagePlacementPoint()`) — lets "view on board" focus the actual note instead of just its tile's center. Only present once published, same as `tile`. */
  boardPoint: { x: number; y: number } | null;
  /** EPIC: Published Note Edit + Re-approval — non-null only while a proposed content edit is awaiting admin review; `state` stays "published" the whole time (see schema.ts's `pendingContent` comment). The owner's own archive is the one place this is ever exposed to a client. */
  pendingContent: string | null;
  /** Set only after the most recent revision was rejected; cleared the moment a new one is submitted. */
  revisionRejectionReason: string | null;
}

export interface TimeRange {
  from?: Date;
  to?: Date;
}

/**
 * EPIC 024: the private archive's paginated read shape — same
 * `{items, total}` convention `NotificationPage` already established, so
 * `/me/archive` can page past the old flat 60-item ceiling (now the page
 * size, not a limit).
 */
export interface ArchivePage {
  items: ArchiveMessage[];
  total: number;
}

export type DigitalStatus = "not_applicable" | "waiting" | "granted";

/**
 * One row in the personal Memory Project library — composes
 * MemoryProject + its source message + its digital/physical fulfilment
 * state into one view-ready shape, so the page component stays a plain
 * renderer. See "Memory Project library" in CLAUDE.md.
 */
export interface MemoryLibraryItem {
  projectId: string;
  /** null only for a deleted account's retained project (migration 0031). */
  messageId: string | null;
  noteContent: string | null;
  noteTemplateId: string | null;
  /** EPIC — Kart Yazı Tipi Seçenekleri: the writer's own text typeface — rendering metadata, same privacy tier as `noteTemplateId`. */
  noteFontFamily: NoteTextFontFamily | null;
  noteTextAlign: NoteTextAlign | null;
  noteLanguage: string | null;
  captureMode: "note_only" | "note_with_surrounding";
  outputType: "personal_pdf" | "digital_frame" | "physical_gift";
  frameName: string | null;
  createdAt: string;
  digitalStatus: DigitalStatus;
  /** personal_pdf only: a memory_pdf_unlocks row exists for it (any source). Always false for other output types. */
  pdfUnlocked: boolean;
  /** The source message is still public (approved, fully placed) — the same check PDF generation enforces. */
  sourceAvailable: boolean;
  physicalOrder: { orderNumber: string; status: string } | null;
}
