"use client";

import { cardTextLength, cardLineAligns, isLineByLine, plainCardText, toLineBoxes } from "@/features/notes/lib/lineText";
import { getNoteTemplate } from "@/features/notes/config/templates";
import { effectiveTextAlign } from "@/features/notes/lib/textAlign";
import { ataturkLabelLocale, formTextAlign, isAtaturkCard } from "@/features/notes/config/ataturkCards";
import type { NoteData, NoteTextAlign } from "@/features/notes/types";
import { TemplatePicker } from "@/features/notes/components/TemplatePicker";
import { TextAlignField } from "@/features/messages/components/TextAlignField";
import { normalizeCardContent } from "@/features/messages/lib/messageContent";
import { CardTextInput } from "@/features/messages/components/CardTextInput";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { SignInOptions } from "@/components/auth/SignInOptions";
import { PageContainer } from "@/components/layout/PageContainer";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CreateCardPdf } from "@/features/memories/components/CreateCardPdf";
import { PdfDownloadButton } from "@/features/memories/components/PdfDownloadButton";
import { CARD_DATE_TIME_ZONE } from "@/features/notes/lib/cardDate";
import { Note } from "@/features/notes/components/Note";
import { templateDisplayName } from "@/features/notes/lib/templateDisplayName";
import {
  QuoteAttributionFields,
  quoteAttributionDraftError,
  quoteAttributionDraftFor,
  quoteAttributionErrorMessage,
  toQuoteAttributionInput,
  type QuoteAttributionDraft,
} from "@/features/messages/components/QuoteAttributionFields";
import { ShowDateField } from "@/features/messages/components/ShowDateField";
import { MESSAGE_MAX_LENGTH } from "@/features/messages/types";
import { deleteMyCard, setMessageWallVisibility, submitMessageRevision } from "@/features/profile/actions";
import { ArchiveSearchFilter } from "@/features/profile/components/ArchiveSearchFilter";
import { TimeRangeFilter } from "@/features/profile/components/TimeRangeFilter";
import { CARD_STATES } from "@/features/profile/lib/cardState";
import type { ArchiveMessage, CardKeepsake, SavedCard } from "@/features/profile/types";
import { useLocale } from "@/i18n/LocaleProvider";
import type { Dictionary } from "@/i18n/translations";
import { cn } from "@/lib/cn";

interface MyCardsContentProps {
  isSignedIn: boolean;
  messages: ArchiveMessage[];
  /** Other people's cards the user saved — only passed on the unfiltered first page. */
  savedCards: SavedCard[];
  page: number;
  totalPages: number;
}

/**
 * EPIC 024: preserves every existing query param (in practice, just
 * `from`/`to`) while only touching `page` — so Prev/Next never disturbs
 * the active date filter. `page` 1 drops the param entirely rather than
 * writing `?page=1`, keeping the default URL clean.
 */
function pageHref(pathname: string, searchParams: URLSearchParams, page: number): string {
  const next = new URLSearchParams(searchParams);
  if (page <= 1) next.delete("page");
  else next.set("page", String(page));
  const qs = next.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

function stateLabel(dictionary: Dictionary, state: ArchiveMessage["state"]): string {
  return {
    pending: dictionary.archive.statePending,
    published: dictionary.archive.statePublished,
    hidden: dictionary.archive.stateHidden,
    not_published: dictionary.archive.stateNotPublished,
  }[state];
}

/** The board camera URL for a message's own world point — not its tile's center — so "view on board" opens directly on the actual note. */
function boardLinkFor(point: { x: number; y: number }): string {
  return `/board?x=${Math.round(point.x)}&y=${Math.round(point.y)}&z=1`;
}

export function MyCardsContent({ isSignedIn, messages: initialMessages, savedCards, page, totalPages }: MyCardsContentProps) {
  const { dictionary, locale } = useLocale();
  const searchParams = useSearchParams();
  const hasDateFilter = searchParams.has("from") || searchParams.has("to");
  const router = useRouter();

  function removeCard(id: string) {
    setMessages((current) => current.filter((message) => message.id !== id));
    // Counts and paging come from the server.
    router.refresh();
  }

  const hasSearch = (searchParams.get("q") ?? "").trim().length > 0;
  const activeState = CARD_STATES.find((state) => state === searchParams.get("status"));
  const hasFilter = hasDateFilter || hasSearch || activeState !== undefined;
  const [messages, setMessages] = useState(initialMessages);
  // `messages` is local state (not read straight from the prop) so
  // WallVisibilityToggle/EditMessageAction can apply an optimistic update
  // without a full re-fetch — but that means it also needs to be
  // re-synced whenever the *server* sends a genuinely new result set (a
  // search, date-filter, or page change all reach this component as a new
  // `initialMessages` prop via a client-side navigation, not a fresh
  // mount). Adjusted during render (not in an effect) per the React docs'
  // "adjusting state when a prop changes" pattern, avoiding an extra
  // render pass.
  const [prevInitialMessages, setPrevInitialMessages] = useState(initialMessages);
  if (initialMessages !== prevInitialMessages) {
    setPrevInitialMessages(initialMessages);
    setMessages(initialMessages);
  }

  if (!isSignedIn) {
    return (
      <div className="flex min-h-page-panel items-center justify-center py-16">
        <PageContainer className="mx-auto flex max-w-md flex-col items-center gap-6 text-center">
          <h1 className="font-display text-2xl font-medium text-navy">{dictionary.archive.pageTitle}</h1>
          <SignInOptions redirectTo="/me/cards" />
        </PageContainer>
      </div>
    );
  }

  return (
    <PageContainer className="mx-auto flex max-w-5xl flex-col gap-8 py-16">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="font-display text-2xl font-medium text-navy">{dictionary.archive.pageTitle}</h1>
        <p className="text-sm text-ink-soft">{dictionary.archive.subtitle}</p>
        <Link href="/how-it-works#my-cards" className="text-xs font-medium text-orange-ink underline underline-offset-2 hover:text-navy">
          {dictionary.nav.howItWorks}
        </Link>
      </div>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <nav aria-label={dictionary.archive.filterLabel} className="flex flex-wrap justify-center gap-2">
          {[undefined, ...CARD_STATES].map((state) => (
            <Link
              key={state ?? "all"}
              href={statusHref(searchParams, state)}
              aria-current={state === activeState ? "page" : undefined}
              className={cn(
                "rounded-pill border px-4 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange",
                state === activeState ? "border-navy bg-navy text-white" : "border-border bg-surface text-ink-soft hover:border-navy/40 hover:text-navy"
              )}
            >
              {state ? stateLabel(dictionary, state) : dictionary.archive.filterAll}
            </Link>
          ))}
        </nav>
        <TimeRangeFilter />
        <ArchiveSearchFilter />
      </div>

      {messages.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-ink-soft">
            {hasSearch
              ? dictionary.archive.emptyMessageSearch
              : activeState
                ? dictionary.archive.emptyMessageState
                : hasDateFilter
                  ? dictionary.archive.emptyMessage
                  : dictionary.archive.emptyMessageAllTime}
          </p>
          {hasFilter ? (
            <Link href="/me/cards" className="text-sm font-medium text-ink-soft hover:text-navy">
              {dictionary.archive.showAllAction}
            </Link>
          ) : (
            <Link href="/write" className="text-sm font-medium text-ink-soft hover:text-navy">
              {dictionary.nav.writeThought}
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {messages.map((message) => {
            const template = getNoteTemplate(message.templateId);
            const eligibleForWall = message.state === "published" && !message.isAnonymous;
            const hasPendingRevision = message.pendingContent !== null;
            const editEligible = message.state === "published" && !hasPendingRevision;
            return (
              <li key={message.id} className="relative flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4">
                <CardMenu messageId={message.id} onDeleted={() => removeCard(message.id)} />
                <div className="flex justify-center px-6">
                  <Note
                    variant="static"
                    note={{
                      id: message.id,
                      content: message.content,
                      authorName: "",
                      authorImage: null,
                      templateId: message.templateId,
                      fontFamily: message.fontFamily,
                      textAlign: message.textAlign,
                      isQuote: message.isQuote,
                      quoteAuthor: message.quoteAuthor,
                      size: "sm",
                      rotation: 0,
                      position: { top: "0%", left: "0%" },
                      language: message.language,
                    }}
                  />
                </div>
                <div className="flex flex-1 flex-col justify-end gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      className={cn(
                        "normal-case",
                        message.state === "published" && "border-navy/20 bg-navy/5 text-navy",
                        message.state === "pending" && "border-orange/30 bg-orange-tint/60 text-orange-ink",
                        (message.state === "hidden" || message.state === "not_published") && "border-border bg-canvas text-ink-soft"
                      )}
                    >
                      {stateLabel(dictionary, message.state)}
                    </Badge>
                    <Badge className="border-border bg-canvas normal-case text-ink-soft">
                      {message.isAnonymous ? dictionary.moderation.anonymousBadge : dictionary.moderation.namedBadge}
                    </Badge>
                    {hasPendingRevision && (
                      <Badge className="border-orange/30 bg-orange-tint/60 normal-case text-orange-ink">
                        {dictionary.archive.editPendingBadge}
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-ink-soft">
                    {/* A fixed time zone and locale-independent server render: no hydration mismatch. */}
                    {formatCardDate(message.createdAt, locale)} · {templateDisplayName(template, dictionary)}
                  </span>
                  {!hasPendingRevision && message.revisionRejectionReason && (
                    <p className="text-xs text-ink-soft">{dictionary.archive.editRejectedNotice}</p>
                  )}
                  {message.state === "published" ? (
                    <CreateCardPdf messageId={message.id} />
                  ) : (
                    <p className="text-xs text-ink-soft">
                      {message.state === "pending" ? dictionary.archive.pdfAfterPublishHint : dictionary.archive.pdfUnavailableHint}
                    </p>
                  )}
                  <KeepsakeList keepsakes={message.keepsakes} messageId={message.id} sourceAvailable={message.state === "published"} />
                  <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                    {message.boardPoint && message.state === "published" && (
                      <Link href={boardLinkFor(message.boardPoint)} className="text-ink-soft hover:text-navy">
                        {dictionary.archive.viewOnBoardAction}
                      </Link>
                    )}
                    {message.state === "published" && (
                      <Link href={`/share/${message.id}`} className="text-ink-soft hover:text-navy">
                        {dictionary.share.shareAction}
                      </Link>
                    )}
                    {eligibleForWall && (
                      <WallVisibilityToggle
                        messageId={message.id}
                        showOnPersonalWall={message.showOnPersonalWall}
                        onChange={(next) =>
                          setMessages((current) =>
                            current.map((m) => (m.id === message.id ? { ...m, showOnPersonalWall: next } : m))
                          )
                        }
                      />
                    )}
                    {editEligible && (
                      <EditMessageAction
                        messageId={message.id}
                        content={message.content}
                        isQuote={message.isQuote}
                        quoteAuthor={message.quoteAuthor}
                        showDate={message.showDate}
                        onDateSaved={(next) =>
                          setMessages((current) => current.map((m) => (m.id === message.id ? { ...m, showDate: next } : m)))
                        }
                        fontFamily={message.fontFamily}
                        textAlign={message.textAlign}
                        onAlignSaved={(textAlign, content) =>
                          setMessages((current) => current.map((m) => (m.id === message.id ? { ...m, textAlign, content } : m)))
                        }
                        templateId={message.templateId}
                        onSubmitted={(newContent) =>
                          setMessages((current) =>
                            current.map((m) =>
                              m.id === message.id ? { ...m, pendingContent: newContent, revisionRejectionReason: null } : m
                            )
                          )
                        }
                      />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* EPIC 024: reuses notifications.pagination* — the wording ("Previous"/
          "Next"/"{page} / {total}") is fully generic, not notification-specific,
          matching CLAUDE.md's existing precedent of reusing dictionary strings
          across features rather than duplicating identical copy under a new key. */}
      {totalPages > 1 && (
        <nav aria-label={dictionary.archive.pageTitle} className="flex items-center justify-between gap-4 pt-2 text-sm">
          {page > 1 ? (
            <Link href={pageHref("/me/cards", searchParams, page - 1)} className="font-medium text-navy hover:text-orange">
              {dictionary.notifications.paginationPrev}
            </Link>
          ) : (
            <span aria-hidden="true" />
          )}
          <span className="text-ink-soft">
            {dictionary.notifications.paginationLabel.replace("{page}", String(page)).replace("{total}", String(totalPages))}
          </span>
          {page < totalPages ? (
            <Link href={pageHref("/me/cards", searchParams, page + 1)} className="font-medium text-navy hover:text-orange">
              {dictionary.notifications.paginationNext}
            </Link>
          ) : (
            <span aria-hidden="true" />
          )}
        </nav>
      )}

      {savedCards.length > 0 && (
        <section className="flex flex-col gap-4 border-t border-border pt-8">
          <div className="flex flex-col items-center gap-1 text-center">
            <h2 className="font-display text-xl font-medium text-navy">{dictionary.archive.savedHeading}</h2>
            <p className="text-sm text-ink-soft">{dictionary.archive.savedSubtitle}</p>
          </div>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedCards.map((card) => (
              <li key={card.messageId} className="flex min-w-0 flex-col justify-end gap-3 rounded-lg border border-border bg-surface p-4">
                {card.note ? (
                  <div className="flex justify-center">
                    <Note
                      variant="static"
                      note={{
                        ...card.note,
                        id: card.messageId,
                        authorName: "",
                        authorImage: null,
                        size: "sm",
                        rotation: 0,
                        position: { top: "0%", left: "0%" },
                      }}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-ink-soft">{dictionary.memory.notEligibleTitle}</p>
                )}
                {card.note && <CreateCardPdf messageId={card.messageId} />}
                <KeepsakeList keepsakes={card.keepsakes} messageId={card.messageId} sourceAvailable={card.note !== null} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageContainer>
  );
}

/** The support address inside a sentence, as a mail link. */
function SupportText({ text }: { text: string }) {
  const address = "destek@mind-ot.com";
  const [before, after = ""] = text.split(address);
  return (
    <>
      {before}
      <a href={`mailto:${address}`} className="font-medium underline">
        {address}
      </a>
      {after}
    </>
  );
}

/** The card's "⋯" menu. "Delete" is only ever offered on the user's own cards. */
function CardMenu({ messageId, onDeleted }: { messageId: string; onDeleted: () => void }) {
  const { dictionary } = useLocale();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<"order" | "other" | null>(null);
  const [isPending, startTransition] = useTransition();

  // Closed by a press outside, never by losing focus alone: WebKit (every
  // iPhone browser, Safari on Mac) doesn't focus a button that is tapped or
  // clicked, so a close-on-blur removed "Delete" before its click could land.
  useEffect(() => {
    function closeOnOutsidePress(event: PointerEvent) {
      const menu = menuRef.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    }
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, []);

  function handleDelete() {
    setFailure(null);
    startTransition(async () => {
      const result = await deleteMyCard(messageId).catch(() => ({ ok: false, error: undefined }));
      setConfirming(false);
      if (result.ok) onDeleted();
      else setFailure(result.error === "order-in-progress" ? "order" : "other");
    });
  }

  return (
    <>
      <details
        ref={menuRef}
        className="absolute right-2 top-2 z-10"
        onBlur={(event) => {
          // Keyboard: focus moved on to something else (null = WebKit's tap, see above).
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }}
      >
        <summary
          aria-label={dictionary.archive.cardMenuLabel}
          className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full text-lg text-ink-soft hover:bg-canvas hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange [&::-webkit-details-marker]:hidden"
        >
          ⋯
        </summary>
        <div className="absolute right-0 top-10 min-w-32 rounded-md border border-border bg-surface p-1 shadow-card">
          <button
            type="button"
            onClick={() => {
              if (menuRef.current) menuRef.current.open = false;
              setConfirming(true);
            }}
            className="w-full rounded px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-canvas"
          >
            {dictionary.archive.deleteAction}
          </button>
        </div>
      </details>
      {failure && (
        <p role="alert" className="mr-9 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
          {failure === "order" ? <SupportText text={dictionary.archive.deleteOrderBlocked} /> : dictionary.archive.deleteError}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          open
          title={dictionary.archive.deleteConfirmTitle}
          body={dictionary.archive.deleteConfirmBody}
          cancelLabel={dictionary.archive.deleteCancel}
          confirmLabel={dictionary.archive.deleteConfirmAction}
          confirmDisabled={isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={handleDelete}
        />
      )}
    </>
  );
}

/** Digital frames and physical orders already made for a card — only ever shown when there are some. */
function KeepsakeList({ keepsakes, messageId, sourceAvailable }: { keepsakes: CardKeepsake[]; messageId: string; sourceAvailable: boolean }) {
  const { dictionary } = useLocale();
  if (keepsakes.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 border-t border-border pt-2 text-xs text-ink-soft">
      {keepsakes.map((keepsake) => (
        <li key={keepsake.projectId} className="flex flex-col items-start gap-1">
          <span className="font-medium text-navy">
            {keepsake.outputType === "digital_frame" ? dictionary.memory.outputDigitalFrame : dictionary.memory.outputPhysicalGift}
          </span>
          {keepsake.physicalOrder && (
            <span>
              <span className="font-mono">{keepsake.physicalOrder.orderNumber}</span> · {physicalStatusLabel(dictionary, keepsake.physicalOrder.status)}
            </span>
          )}
          {keepsake.outputType === "digital_frame" &&
            sourceAvailable &&
            (keepsake.granted ? (
              <span className="flex flex-wrap items-start gap-2">
                <PdfDownloadButton projectId={keepsake.projectId} />
                <PdfDownloadButton format="jpg" projectId={keepsake.projectId} />
              </span>
            ) : (
              // The access code is entered on the card's own page.
              <Link href={`/memory/${messageId}`} className="font-medium text-orange-ink hover:underline">
                {dictionary.memory.redeemButton}
              </Link>
            ))}
        </li>
      ))}
    </ul>
  );
}

function physicalStatusLabel(dictionary: Dictionary, status: string): string {
  const labels: Record<string, string> = {
    pending: dictionary.adminOrders.statusPending,
    awaiting_dilekkutum_order: dictionary.adminOrders.statusAwaitingDilekkutum,
    matched: dictionary.adminOrders.statusMatched,
    in_production: dictionary.adminOrders.statusInProduction,
    packaged: dictionary.adminOrders.statusPackaged,
    shipped: dictionary.adminOrders.statusShipped,
    completed: dictionary.adminOrders.statusCompleted,
    cancelled: dictionary.adminOrders.statusCancelled,
  };
  return labels[status] ?? status;
}

/** Date in the card's one time zone, written the reader's way. */
function formatCardDate(createdAt: string, locale: string): string {
  return new Date(createdAt).toLocaleDateString(locale, { timeZone: CARD_DATE_TIME_ZONE });
}

/** Keeps search/date, restarts at page 1. */
function statusHref(searchParams: URLSearchParams, state: ArchiveMessage["state"] | undefined): string {
  const next = new URLSearchParams(searchParams);
  next.delete("page");
  if (state) next.set("status", state);
  else next.delete("status");
  const qs = next.toString();
  return qs ? `/me/cards?${qs}` : "/me/cards";
}

function WallVisibilityToggle({
  messageId,
  showOnPersonalWall,
  onChange,
}: {
  messageId: string;
  showOnPersonalWall: boolean;
  onChange: (next: boolean) => void;
}) {
  const { dictionary } = useLocale();
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    const next = !showOnPersonalWall;
    startTransition(async () => {
      const result = await setMessageWallVisibility(messageId, next);
      if (result.ok) onChange(next);
    });
  }

  return (
    <button type="button" onClick={handleClick} disabled={isPending} className="text-ink-soft hover:text-navy disabled:opacity-50">
      {showOnPersonalWall ? dictionary.archive.removeFromWallAction : dictionary.archive.addToWallAction}
    </button>
  );
}

/**
 * EPIC: Published Note Edit + Re-approval — a published note's "Düzenle"
 * entry point. Built on a native `<dialog>` for the same reasons
 * `ConfirmDialog`/`OnboardingModal` already are (top-layer stacking, focus
 * trapping, Escape-to-close for free) — a small, dedicated dialog rather
 * than reusing `ConfirmDialog` itself, since this needs a full pre-filled
 * textarea, not a reason field. Deliberately does NOT reuse
 * `WriteThoughtForm` — identity/anonymity/language/consent were fixed at
 * submission time and stay out of scope for an edit (see submitMessage's
 * own "anonymity enforced server-side" comment): only the text changes —
 * and (MB-01) whose words they are, which goes through the same review.
 */
function EditMessageAction({
  messageId,
  content,
  isQuote,
  quoteAuthor,
  showDate,
  textAlign,
  templateId,
  fontFamily,
  onSubmitted,
  onDateSaved,
  onAlignSaved,
}: {
  messageId: string;
  content: string;
  isQuote: boolean;
  quoteAuthor: string | null;
  showDate: boolean;
  onDateSaved: (next: boolean) => void;
  textAlign: NoteTextAlign | undefined;
  /** An alignment change that needed no review: the card as it is now. */
  onAlignSaved: (textAlign: NoteTextAlign, content: string) => void;
  templateId: string;
  fontFamily: NoteData["fontFamily"];
  onSubmitted: (newContent: string) => void;
}) {
  const { dictionary } = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => plainCardText(content));
  const [lineByLine, setLineByLine] = useState(() => isLineByLine(content));
  const [lineAligns, setLineAligns] = useState(() => (isLineByLine(content) ? cardLineAligns(content) : []));
  const [design, setDesign] = useState(templateId);
  const [pickedAlign, setAlign] = useState<NoteTextAlign>(textAlign ?? "auto");
  // Moving a card onto an Atatürk design centres it, unless an alignment was chosen; a card already on one is left as it is.
  const align = isAtaturkCard(templateId) ? pickedAlign : formTextAlign(pickedAlign, design);
  // What a line without its own alignment shows: the card's (the football disc is always centred).
  const shape = getNoteTemplate(design).shape;
  const chosenAlign = effectiveTextAlign(align, shape);
  const [attribution, setAttribution] = useState<QuoteAttributionDraft>(() => quoteAttributionDraftFor(isQuote, quoteAuthor));
  const [dateDraft, setDateDraft] = useState(showDate);
  const [error, setError] = useState<string | null>(null);
  /** What the last save did: sent to review, or (date only) applied at once. */
  const [success, setSuccess] = useState<"queued" | "saved" | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function openDialog() {
    setDraft(plainCardText(content));
    setLineByLine(isLineByLine(content));
    setLineAligns(isLineByLine(content) ? cardLineAligns(content) : []);
    setAttribution(quoteAttributionDraftFor(isQuote, quoteAuthor));
    setDateDraft(showDate);
    setDesign(templateId);
    setAlign(textAlign ?? "auto");
    setError(null);
    setSuccess(null);
    setOpen(true);
  }

  function closeDialog() {
    setOpen(false);
  }

  function handleSubmit() {
    setError(null);
    // Line by line: the boxes joined by "\n" — the server skips the empty ones and marks the card.
    const trimmed = draft.trim();
    const cardText = normalizeCardContent(draft, lineByLine, lineAligns);
    if (!trimmed) {
      setError(dictionary.archive.editErrorEmpty);
      return;
    }
    if (cardTextLength(cardText) > MESSAGE_MAX_LENGTH) {
      setError(dictionary.archive.editErrorTooLong);
      return;
    }
    const attributionError = quoteAttributionDraftError(attribution);
    if (attributionError) {
      setError(quoteAttributionErrorMessage(attributionError, dictionary.quote));
      return;
    }
    startTransition(async () => {
      const result = await submitMessageRevision(messageId, trimmed, toQuoteAttributionInput(attribution), dateDraft, lineByLine, lineAligns, {
        templateId: design,
        textAlign: align,
      });
      if (!result.ok) {
        setError(
          result.error === "quote-author-required" || result.error === "quote-author-too-long"
            ? quoteAttributionErrorMessage(result.error, dictionary.quote)
            : dictionary.archive.editErrorGeneric
        );
        return;
      }
      const queued = result.data?.queued !== false;
      setSuccess(queued ? "queued" : "saved");
      if (dateDraft !== showDate) onDateSaved(dateDraft);
      // The card's own alignment applies at once either way; the lines' marks only when nothing is reviewed.
      if (!queued) onAlignSaved(align, cardText);
      else {
        if (align !== (textAlign ?? "auto")) onAlignSaved(align, content);
        onSubmitted(cardText);
      }
    });
  }

  return (
    <>
      <button type="button" onClick={openDialog} className="text-ink-soft hover:text-navy">
        {dictionary.archive.editAction}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) closeDialog();
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg border border-border bg-surface p-0 shadow-card backdrop:bg-navy/50 backdrop:backdrop-blur-sm"
      >
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 id={headingId} className="font-display text-lg font-medium text-navy">
            {dictionary.archive.editDialogTitle}
          </h2>
          {success ? (
            <>
              <p className="text-sm leading-relaxed text-ink-soft">
                {success === "saved" ? dictionary.archive.savedAtOnceMessage : dictionary.archive.editSuccessMessage}
              </p>
              <div className="flex justify-end pt-1">
                <Button type="button" size="sm" onClick={closeDialog}>
                  {dictionary.archive.editCancelAction}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-ink-soft">{dictionary.archive.editExplanation}</p>
              {open && <TemplatePicker value={design} onChange={setDesign} label={dictionary.write.templateLabel} currentTemplateId={templateId} labelLocale={ataturkLabelLocale(templateId) ?? undefined} />}
              <div className="mx-auto w-44">
                <Note
                  variant="static"
                  note={{
                    id: `edit-${messageId}-preview`,
                    content: normalizeCardContent(draft, lineByLine, lineAligns),
                    authorName: "",
                    templateId: design,
                    fontFamily,
                    textAlign: align,
                    isQuote: attribution.choice === "quote",
                    quoteAuthor: attribution.choice === "quote" && !attribution.quoteAuthorUnknown ? attribution.quoteAuthor : null,
                    size: "md",
                    rotation: 0,
                    position: { top: "0%", left: "0%" },
                  }}
                />
              </div>
              <CardTextInput
                id={`edit-${messageId}-content`}
                ariaLabel={dictionary.write.contentLabel}
                value={draft}
                onValueChange={setDraft}
                lineByLine={lineByLine}
                onLineByLineChange={setLineByLine}
                maxLength={MESSAGE_MAX_LENGTH}
                lineAligns={lineAligns}
                onLineAlignsChange={setLineAligns}
                cardAlign={chosenAlign === "auto" ? "left" : chosenAlign}
                alignable={shape !== "football"}
                rows={4}
                className="w-full rounded-md border border-border bg-canvas p-2.5 text-sm text-ink shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"
              />
              <span className="text-right text-xs text-ink-soft">
                {lineByLine ? toLineBoxes(draft).reduce((sum, line) => sum + [...line].length, 0) : [...draft].length}/{MESSAGE_MAX_LENGTH}
              </span>
              <TextAlignField
                // As in the writing form: "auto" draws left everywhere but the football disc.
                value={chosenAlign === "auto" ? "left" : chosenAlign}
                disabled={shape === "football"}
                onPick={setAlign}
                onPressed={() => setLineAligns([])}
              />
              <QuoteAttributionFields idPrefix={`edit-${messageId}`} value={attribution} onChange={setAttribution} showError={false} />
              <ShowDateField
                id={`edit-${messageId}-show-date`}
                checked={dateDraft}
                onChange={setDateDraft}
                label={dictionary.write.showDateLabel}
                hint={dictionary.archive.showDateEditHint}
              />
              {error && <p className="text-xs text-red-600">{error}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" size="sm" onClick={closeDialog}>
                  {dictionary.archive.editCancelAction}
                </Button>
                <Button type="button" size="sm" onClick={handleSubmit} disabled={isPending}>
                  {dictionary.archive.editSubmitAction}
                </Button>
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
