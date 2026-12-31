"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { SignInOptions } from "@/components/auth/SignInOptions";
import { Note } from "@/features/notes/components/Note";
import { TemplatePicker } from "@/features/notes/components/TemplatePicker";
import { getActiveNoteTemplates, getNoteTemplate } from "@/features/notes/config/templates";
import { toNoteTextAlign } from "@/features/notes/lib/textAlign";
import { noteFontFamilyClass } from "@/features/notes/lib/textScale";
import type { NoteData, NoteTextAlign, NoteTextFontFamily } from "@/features/notes/types";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { locales, localeLabels, type Locale } from "@/i18n/config";
import { useLocale } from "@/i18n/LocaleProvider";
import { submitMessage, type SubmitMessageError } from "../actions";
import { CONTENT_CONSENT_VERSION } from "../consent";
import { MESSAGE_MAX_LENGTH as maxLength } from "../types";
import { consumeWriteDraft, saveWriteDraft } from "../lib/draftPersistence";
import { normalizeCardContent } from "../lib/messageContent";
import { MAX_CARD_LINES, toLineAlign, toLineBoxes, type LineAlign } from "@/features/notes/lib/lineText";
import { PinnedPreview } from "./PinnedPreview";
import { CardTextInput } from "./CardTextInput";
import {
  ChoiceOption,
  EMPTY_QUOTE_ATTRIBUTION,
  QuoteAttributionFields,
  quoteAttributionDraftError,
  quoteAttributionErrorMessage,
  toQuoteAttributionInput,
  type QuoteAttributionDraft,
} from "./QuoteAttributionFields";
import { ShowDateField } from "./ShowDateField";

interface WriteThoughtFormProps {
  invitationToken?: string;
  /**
   * `null` for a signed-out visitor — deliberate: the write UI (content,
   * template, identity, language) is now shown *before* Google sign-in,
   * not gated behind it, so a person can compose their thought first. See
   * "Mandatory content-responsibility consent" in CLAUDE.md for why, and
   * `WritePageContent`/`InvitePageContent` for the page-level change this
   * required (they used to hide this whole component until authenticated).
   */
  sessionUser: { name: string | null; email: string | null; image: string | null } | null;
  /**
   * EPIC 013: `true` only when `sessionUser` is set AND that account's
   * `status` is "suspended" (a fresh server-side read the page itself did
   * — see WritePageContent/InvitePageContent). Purely a proactive UX
   * signal so a suspended writer sees a clear message before even trying
   * to submit, never the actual enforcement — `submitMessage` re-checks
   * this itself from a fresh DB read regardless of what this prop says.
   */
  isSuspended?: boolean;
}

/**
 * EPIC — Kart Yazı Tipi Seçenekleri: the font choices, in the order
 * they're shown. Each button's own `className` renders its label in the
 * actual typeface it selects (`noteFontFamilyClass` — the same mapping
 * `Note.tsx` uses for the real card, so this preview is never a second,
 * possibly-drifting source of truth for "which Tailwind class means which
 * font"). "modern" has no extra class — it's the page's own default
 * `font-sans`, exactly like Note.tsx's default case.
 */
const FONT_OPTIONS: {
  value: NoteTextFontFamily;
  labelKey:
    | "fontModernLabel"
    | "fontClassicLabel"
    | "fontHandwrittenLabel"
    | "fontTypewriterLabel"
    | "fontSerifLabel"
    | "fontMonoLabel"
    | "fontElegantLabel"
    | "fontBoldLabel";
  className: string;
}[] = [
    { value: "modern", labelKey: "fontModernLabel", className: noteFontFamilyClass("modern") },
    { value: "classic", labelKey: "fontClassicLabel", className: noteFontFamilyClass("classic") },
    { value: "handwritten", labelKey: "fontHandwrittenLabel", className: noteFontFamilyClass("handwritten") },
    { value: "typewriter", labelKey: "fontTypewriterLabel", className: noteFontFamilyClass("typewriter") },
    { value: "serif", labelKey: "fontSerifLabel", className: noteFontFamilyClass("serif") },
    { value: "mono", labelKey: "fontMonoLabel", className: noteFontFamilyClass("mono") },
    { value: "elegant", labelKey: "fontElegantLabel", className: noteFontFamilyClass("elegant") },
    { value: "bold", labelKey: "fontBoldLabel", className: noteFontFamilyClass("bold") },
  ];

/** The three alignments a writer picks from; "auto" is the untouched default, not an option. */
const ALIGN_OPTIONS: { value: Exclude<NoteTextAlign, "auto">; labelKey: "textAlignLeftLabel" | "textAlignCenterLabel" | "textAlignRightLabel" }[] = [
  { value: "left", labelKey: "textAlignLeftLabel" },
  { value: "center", labelKey: "textAlignCenterLabel" },
  { value: "right", labelKey: "textAlignRightLabel" },
];

export function WriteThoughtForm({ invitationToken, sessionUser, isSuspended = false }: WriteThoughtFormProps) {
  const { locale, dictionary } = useLocale();
  const defaultTemplateId = getActiveNoteTemplates()[0]?.id ?? "";

  const [content, setContent] = useState("");
  // "Write line by line": `content` then holds the six line boxes joined by "\n".
  const [lineByLine, setLineByLine] = useState(false);
  // Line by line: a line's own alignment; a missing entry follows `textAlign`.
  const [lineAligns, setLineAligns] = useState<(LineAlign | undefined)[]>([]);
  const formRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [templateId, setTemplateId] = useState(defaultTemplateId);
  const [fontFamily, setFontFamily] = useState<NoteTextFontFamily>("modern");
  // "auto" until the writer picks one — the card's own alignment, as every earlier message has.
  const [textAlign, setTextAlign] = useState<NoteTextAlign>("auto");
  const [displayName, setDisplayName] = useState(sessionUser?.name ?? "");
  const [isAnonymous, setIsAnonymous] = useState(true);
  // MB-01 "Bu söz kimin?": no default — the writer picks own words or a quote.
  const [attribution, setAttribution] = useState<QuoteAttributionDraft>(EMPTY_QUOTE_ATTRIBUTION);
  const [showDate, setShowDate] = useState(false);
  const [language, setLanguage] = useState<Locale>(locale);
  const [consentChecked, setConsentChecked] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<{ ok: boolean; error?: SubmitMessageError } | null>(null);

  // Bridges a draft across the one full navigation this flow can't avoid:
  // Google OAuth. See lib/draftPersistence.ts's doc comment for the full
  // reasoning and for why this is a plain client-side localStorage bridge,
  // not a new persistence system.
  const isFirstPersistRunRef = useRef(true);

  // EPIC 033: on a real (especially LAN/mobile) device, a fast typist can
  // get a keystroke's onChange in before the mount-only restore effect
  // below has actually run (effect flush is async; it's not guaranteed to
  // win a race against a real DOM event). Every field setter marks this
  // ref synchronously, so by the time restore runs, it can reliably tell
  // "user already touched the form" from "nothing has happened yet" and
  // skip clobbering real input with a stale draft — confirmed as a real
  // race, not hypothetical.
  const userEditedRef = useRef(false);
  function markEdited() {
    userEditedRef.current = true;
  }

  useEffect(() => {
    // Deliberately an effect, not a `useState(() => consumeWriteDraft(...))`
    // lazy initializer (react-hooks/set-state-in-effect would normally
    // prefer that): this component is server-rendered (no `localStorage`
    // there) before hydrating on the client, so computing initial state
    // from `localStorage` during a lazy initializer would make the
    // client's first render disagree with the server-rendered HTML — a
    // real hydration mismatch on the textarea's controlled value, not a
    // hypothetical one. Restoring after mount, once, is the correct
    // trade-off here; the extra render this causes is a one-time cost
    // for whichever writer is actually returning from a Google redirect.
    const draft = consumeWriteDraft(invitationToken);
    if (!draft) return;
    // The writer already started typing before this restore could run —
    // never overwrite real input with a stale draft. Still consumed above
    // so the stale entry doesn't linger in storage.
    if (userEditedRef.current) return;
    setContent(draft.content);
    setLineByLine(draft.lineByLine === true);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the same one-time restore as the fields around it
    if (Array.isArray(draft.lineAligns)) setLineAligns(draft.lineAligns.slice(0, MAX_CARD_LINES).map(toLineAlign));
    setTemplateId(draft.templateId);
    setFontFamily(draft.fontFamily ?? "modern");
    setTextAlign(toNoteTextAlign(draft.textAlign));
    setIsAnonymous(draft.isAnonymous);
    setAttribution(draft.attribution ?? EMPTY_QUOTE_ATTRIBUTION);
    setDisplayName(draft.displayName);
    setShowDate(draft.showDate === true);
    setLanguage(draft.language);
    // Only honored if it's still the current consent wording — a bumped
    // CONTENT_CONSENT_VERSION means the writer must re-confirm under the
    // new text, exactly as a fresh, un-ticked checkbox would.
    setConsentChecked(draft.consentAccepted && draft.consentVersion === CONTENT_CONSENT_VERSION);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restore is a one-time, mount-only read of whatever draft is currently in storage
  }, []);

  useEffect(() => {
    // Skip the very first run: either there's nothing worth persisting yet,
    // or the restore effect above is still mid-flight and this closure's
    // `content`/etc. are still the pre-restore defaults — persisting them
    // now would immediately clobber the draft we're trying to restore. The
    // next run (triggered by that restore's own state updates, or by any
    // real edit) always reflects current values correctly.
    if (isFirstPersistRunRef.current) {
      isFirstPersistRunRef.current = false;
      return;
    }
    if (sessionUser) return; // already signed in — no OAuth redirect ahead, nothing to bridge
    saveWriteDraft({
      content,
      lineByLine,
      lineAligns,
      templateId,
      fontFamily,
      textAlign,
      isAnonymous,
      attribution,
      displayName,
      showDate,
      language,
      invitationToken,
      consentAccepted: consentChecked,
      consentVersion: CONTENT_CONSENT_VERSION,
    });
  }, [sessionUser, content, lineByLine, lineAligns, templateId, fontFamily, textAlign, isAnonymous, attribution, displayName, showDate, language, consentChecked, invitationToken]);

  // The football disc ignores the choice (always centered); "auto" draws left everywhere else.
  const selectedIsFootball = getNoteTemplate(templateId).shape === "football";
  const displayedAlign: NoteTextAlign = selectedIsFootball ? "center" : textAlign === "auto" ? "left" : textAlign;

  // What the card would be stored as; its length is what the limit counts.
  const cardText = lineByLine ? normalizeCardContent(content, true, lineAligns) : content;
  const charCount = lineByLine ? toLineBoxes(content).reduce((sum, line) => sum + [...line].length, 0) : [...content].length;
  const overLimit = charCount > maxLength;
  // EPIC 045: an "approaching the limit" visual cue — purely a color
  // change (no new copy needed; `characterCount`'s "{count} / {max}" text
  // already says the number), so it reads as urgency without adding a
  // second string to translate across all five locales.
  const nearLimit = !overLimit && charCount >= maxLength - 15;
  const hasContent = cardText.trim().length > 0 && !overLimit;
  const attributionError = quoteAttributionDraftError(attribution);
  const canSubmit = hasContent && attributionError === null && consentChecked && !isPending && !isSuspended;
  const canContinueToGoogle = hasContent && attributionError === null && consentChecked && !isSuspended;
  const redirectTo = invitationToken ? `/invite/${invitationToken}` : "/write";

  const previewAuthor = isAnonymous
    ? dictionary.write.previewAuthorFallback
    : displayName.trim() || sessionUser?.name || dictionary.write.previewAuthorFallback;

  const previewNote: NoteData = {
    id: "preview",
    content: cardText || dictionary.write.contentPlaceholder,
    authorName: previewAuthor,
    authorImage: isAnonymous ? null : (sessionUser?.image ?? null),
    templateId,
    fontFamily,
    textAlign,
    isQuote: attribution.choice === "quote",
    // "" (not yet typed, Unknown not ticked): the preview shows no author line rather than "— Unknown".
    quoteAuthor: attribution.quoteAuthorUnknown ? null : attribution.quoteAuthor.trim(),
    size: "md",
    rotation: -2,
    position: { top: "0%", left: "0%" },
    language,
  };

  // EPIC 026: explains *why* Submit/Continue-with-Google is disabled — the
  // requirement itself (content + consent) is unchanged, this only makes it
  // visible. `null` once both are satisfied. Reported as "checking the
  // consent box doesn't activate Google sign-in" — the real cause was that
  // the button ALSO requires non-empty content, with nothing on screen ever
  // saying so, so a writer who only noticed the checkbox had no way to know
  // why the button stayed disabled.
  // MB-01: once text and consent are in place, an unfinished attribution
  // ("Bu söz kimin?" unanswered, or a quote with no author) is the reason.
  const continueRequirementsHint = overLimit
    ? dictionary.write.errorTooLong
    : hasContent && consentChecked
      ? attributionError
        ? quoteAttributionErrorMessage(attributionError, dictionary.quote)
        : null
      : !hasContent && !consentChecked
        ? dictionary.write.continueRequirementsBoth
        : !hasContent
          ? dictionary.write.continueRequirementsContent
          : dictionary.write.continueRequirementsConsent;

  const errorMessage: Record<SubmitMessageError, string> = {
    "auth-required": dictionary.write.signInRequired,
    "account-suspended": dictionary.write.errorAccountSuspended,
    "rate-limited": dictionary.write.errorRateLimited,
    "consent-required": dictionary.write.errorConsentRequired,
    "empty-content": dictionary.write.errorEmpty,
    "too-long": dictionary.write.errorTooLong,
    "invalid-template": dictionary.write.errorGeneric,
    "quote-author-required": quoteAttributionErrorMessage("quote-author-required", dictionary.quote),
    "quote-author-too-long": quoteAttributionErrorMessage("quote-author-too-long", dictionary.quote),
    "invitation-invalid": dictionary.write.errorGeneric,
    "invitation-inactive": dictionary.write.errorGeneric,
  };

  function handleSubmit() {
    if (!canSubmit) return;

    startTransition(async () => {
      const result = await submitMessage({
        content,
        lineByLine,
        lineAligns,
        templateId,
        fontFamily,
        textAlign,
        showDate,
        authorName: displayName,
        isAnonymous,
        ...toQuoteAttributionInput(attribution),
        language,
        invitationToken,
        consentAccepted: consentChecked,
        consentVersion: CONTENT_CONSENT_VERSION,
      });
      setOutcome({ ok: result.ok, error: result.error });
      if (result.ok) {
        setContent("");
        setLineAligns([]);
        // The next thought is asked again — a quote's author never carries over.
        setAttribution(EMPTY_QUOTE_ATTRIBUTION);
        setShowDate(false);
      }
    });
  }

  if (outcome?.ok) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-10 text-center">
        <h2 className="font-display text-2xl font-medium text-navy">{dictionary.write.successTitle}</h2>
        <p className="text-ink-soft">{dictionary.write.successBody}</p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button href="/me/cards">{dictionary.write.viewMyThoughtsAction}</Button>
          <Button variant="ghost" onClick={() => setOutcome(null)}>
            {dictionary.write.writeAnotherButton}
          </Button>
        </div>
      </div>
    );
  }

  return (
    // Wide screens: everything to write and choose on the left, the preview on the right, staying put as
    // the page scrolls. Narrower screens: one column, with a small preview pinned on top once this one
    // is out of sight (PinnedPreview).
    <div ref={formRef} className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-8 lg:items-start">
      <PinnedPreview note={previewNote} anchorRef={previewRef} formRef={formRef} />
      <div className="order-1 flex min-w-0 flex-col gap-2 lg:order-none lg:col-start-1 lg:row-start-1">
        <CardTextInput
          id="content"
          label={dictionary.write.contentLabel}
          value={content}
          onValueChange={(next) => {
            markEdited();
            setContent(next);
          }}
          lineByLine={lineByLine}
          onLineByLineChange={(next) => {
            markEdited();
            setLineByLine(next);
          }}
          // Line by line it counts all lines together.
          maxLength={maxLength}
          lineAligns={lineAligns}
          onLineAlignsChange={(next) => {
            markEdited();
            setLineAligns(next);
          }}
          cardAlign={displayedAlign as LineAlign}
          alignable={!selectedIsFootball}
          rows={5}
          placeholder={dictionary.write.contentPlaceholder}
          className="w-full rounded-md border border-border bg-surface p-4 text-base leading-relaxed text-ink shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"
        />
        <span
          className={cn(
            "self-end text-xs",
            overLimit ? "text-red-600" : nearLimit ? "text-orange-ink font-medium" : "text-ink-soft"
          )}
          aria-live="polite"
        >
          {dictionary.write.characterCount
            .replace("{count}", String(charCount))
            .replace("{max}", String(maxLength))}
        </span>
        {/* Right under the text it describes. Errors stay in the hint under
            the submit button (continueRequirementsHint), like the other requirements. */}
        <div className="pt-2">
          <QuoteAttributionFields
            idPrefix="write"
            value={attribution}
            onChange={(next) => {
              markEdited();
              setAttribution(next);
            }}
            showError={false}
          />
        </div>
      </div>

      <div
        ref={previewRef}
        className="order-2 flex min-w-0 flex-col items-center gap-3 rounded-lg border border-border bg-canvas p-8 lg:sticky lg:top-[calc(6rem+var(--safe-top))] lg:order-none lg:col-start-2 lg:row-span-4 lg:row-start-1"
      >
        <span className="text-xs font-medium uppercase tracking-wide text-ink-soft">
          {dictionary.write.previewLabel}
        </span>
        <Note note={previewNote} variant="static" />
      </div>

      <div className="order-3 flex min-w-0 flex-col gap-2 lg:order-none lg:col-start-1 lg:row-start-2">
        <span className="text-sm font-medium text-navy">{dictionary.write.templateLabel}</span>
        <TemplatePicker
          value={templateId}
          onChange={(id) => {
            markEdited();
            setTemplateId(id);
          }}
          label={dictionary.write.templateLabel}
        />
      </div>

      <div className="order-4 flex min-w-0 flex-col gap-2 lg:order-none lg:col-start-1 lg:row-start-3">
        <span className="text-sm font-medium text-navy">{dictionary.write.fontFamilyLabel}</span>
        <div role="radiogroup" aria-label={dictionary.write.fontFamilyLabel} className="flex gap-2 overflow-x-auto p-0.5 lg:flex-wrap">
          {FONT_OPTIONS.map((option) => {
            const selected = fontFamily === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  markEdited();
                  setFontFamily(option.value);
                }}
                className={cn(
                  "shrink-0 rounded-pill border px-4 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange",
                  option.className,
                  selected
                    ? "border-navy bg-navy text-white"
                    : "border-border bg-surface text-ink-soft hover:border-navy/40 hover:text-navy"
                )}
              >
                {dictionary.write[option.labelKey]}
              </button>
            );
          })}
        </div>
        {/* Native radios: one Tab stop, arrow keys and screen-reader grouping
            come from the browser. Checked shows what the card draws — "auto"
            is left on every card, and the football disc is always centered. */}
        <fieldset
          className="mt-2 flex min-w-0 flex-col gap-2"
          disabled={selectedIsFootball}
          aria-describedby={selectedIsFootball ? "text-align-football-hint" : undefined}
        >
          <legend className="text-sm font-medium text-navy">{dictionary.write.textAlignLabel}</legend>
          <div className="flex gap-2 p-0.5">
            {ALIGN_OPTIONS.map((option) => (
              <label key={option.value} className="shrink-0">
                <input
                  type="radio"
                  name="text-align"
                  value={option.value}
                  checked={displayedAlign === option.value}
                  onChange={() => {
                    markEdited();
                    setTextAlign(option.value);
                  }}
                  // The card's alignment moves every line — also when the pressed one is already chosen.
                  onClick={() => setLineAligns([])}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    "block cursor-pointer rounded-pill border px-4 py-1.5 text-sm transition-colors",
                    "border-border bg-surface text-ink-soft hover:border-navy/40 hover:text-navy",
                    "peer-checked:border-navy peer-checked:bg-navy peer-checked:text-white",
                    "peer-focus-visible:ring-2 peer-focus-visible:ring-orange",
                    "peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
                  )}
                >
                  {dictionary.write[option.labelKey]}
                </span>
              </label>
            ))}
          </div>
          {selectedIsFootball && (
            <p id="text-align-football-hint" className="text-xs text-ink-soft">
              {dictionary.write.textAlignFootballHint}
            </p>
          )}
        </fieldset>
      </div>

      <div className="order-5 flex min-w-0 flex-col gap-6 lg:order-none lg:col-start-1 lg:row-start-4">

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-navy">{dictionary.write.identityHeading}</legend>
          <div role="radiogroup" aria-label={dictionary.write.identityHeading} className="grid gap-3 sm:grid-cols-2">
            <ChoiceOption
              selected={isAnonymous}
              onSelect={() => {
                markEdited();
                setIsAnonymous(true);
              }}
              title={dictionary.write.anonymousLabel}
              hint={dictionary.write.identityAnonymousHint}
            />
            <ChoiceOption
              selected={!isAnonymous}
              onSelect={() => {
                markEdited();
                setIsAnonymous(false);
              }}
              title={dictionary.write.identityNamedLabel}
              hint={dictionary.write.identityNamedHint}
            />
          </div>

          {!isAnonymous && (
            <div className="flex flex-col gap-2 pt-1">
              <label htmlFor="displayName" className="text-sm font-medium text-navy">
                {dictionary.write.nameLabel}
              </label>
              <input
                id="displayName"
                type="text"
                value={displayName}
                onChange={(event) => {
                  markEdited();
                  setDisplayName(event.target.value);
                }}
                placeholder={dictionary.write.namePlaceholder}
                // BUG FIX (EPIC 026): text-sm (14px) is below the 16px
                // threshold Mobile Safari uses to auto-zoom the page on
                // focus — text-[16px] prevents that disruptive zoom/scroll
                // jump on a real phone without changing anything else here.
                className="w-full rounded-md border border-border bg-surface p-2.5 text-[16px] text-ink shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"
              />
            </div>
          )}
        </fieldset>

        <ShowDateField
          id="show-date"
          checked={showDate}
          onChange={(next) => {
            markEdited();
            setShowDate(next);
          }}
          label={dictionary.write.showDateLabel}
          hint={dictionary.write.showDateHint}
        />

        <div className="flex flex-col gap-2">
          <label htmlFor="language" className="text-sm font-medium text-navy">
            {dictionary.write.languageLabel}
          </label>
          <select
            id="language"
            value={language}
            onChange={(event) => {
              markEdited();
              setLanguage(event.target.value as Locale);
            }}
            // BUG FIX (EPIC 026): same Mobile Safari auto-zoom issue as
            // #displayName above — this is the publication-language select
            // specifically (independent of the header's interface-language
            // LanguageSwitcher, also fixed this EPIC), reported as
            // "reverts to English": the underlying state was never actually
            // wrong, the disruptive zoom-on-focus just made the picker feel
            // broken on a real device.
            className="w-full max-w-xs rounded-md border border-border bg-surface p-2.5 text-[16px] text-ink shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"
          >
            {locales.map((code) => (
              <option key={code} value={code}>
                {localeLabels[code]}
              </option>
            ))}
          </select>
        </div>

        {/* Mandatory content-responsibility consent — shown to every writer,
            signed in or not, before either the Google sign-in button or the
            submit button below becomes clickable. See "Mandatory
            content-responsibility consent" in CLAUDE.md. A real, native
            checkbox (never a styled div) with a clickable <label> and
            focus-visible ring — accessibility requirements from that same
            section, not a nice-to-have. */}
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-canvas p-5">
          <span className="text-sm font-medium text-navy">{dictionary.write.consentHeading}</span>
          <label htmlFor="content-consent" className="flex cursor-pointer items-start gap-3">
            <input
              id="content-consent"
              type="checkbox"
              checked={consentChecked}
              onChange={(event) => {
                markEdited();
                setConsentChecked(event.target.checked);
              }}
              required
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-orange focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            />
            <span className="text-sm leading-relaxed text-ink">{dictionary.write.consentText}</span>
          </label>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-7 text-xs text-ink-soft">
            <Link href="/terms" className="hover:text-navy hover:underline">
              {dictionary.footer.terms}
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/community-guidelines" className="hover:text-navy hover:underline">
              {dictionary.footer.guidelines}
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/privacy" className="hover:text-navy hover:underline">
              {dictionary.footer.privacy}
            </Link>
          </div>
        </div>

        {isSuspended && (
          // EPIC 013: proactive, not the enforcement — submitMessage
          // re-checks status itself from a fresh DB read regardless.
          // Deliberately no mention of a reason or any other admin-only
          // detail here — see CLAUDE.md's "User UX" section.
          <p role="alert" className="text-sm text-red-600">
            {dictionary.write.errorAccountSuspended}
          </p>
        )}

        {outcome && !outcome.ok && outcome.error && (
          <p role="alert" className="text-sm text-red-600">
            {errorMessage[outcome.error]}
          </p>
        )}

        {sessionUser ? (
          <div className="flex flex-col items-start gap-2">
            <Button type="button" onClick={handleSubmit} disabled={!canSubmit}>
              {isPending ? dictionary.write.submitting : dictionary.write.submit}
            </Button>
            {!isSuspended && continueRequirementsHint && (
              <p className="text-xs text-ink-soft">{continueRequirementsHint}</p>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-ink-soft">{dictionary.write.signInRequired}</p>
            <SignInOptions redirectTo={redirectTo} disabled={!canContinueToGoogle} align="start" />
            {!isSuspended && continueRequirementsHint && (
              <p className="text-xs text-ink-soft">{continueRequirementsHint}</p>
            )}
          </div>
        )}
        <p className="text-xs text-ink-soft">{dictionary.write.trustNote}</p>
      </div>

    </div>
  );
}
