import type { Locale } from "@/i18n/config";
export type NotePaperTone =
  | "yellow"
  | "cream"
  | "blue"
  | "pink"
  | "kraft"
  | "white"
  | "mint";

export type NoteShape =
  | "sticky"
  | "rect"
  | "torn"
  | "folded"
  | "minimal"
  | "vintage"
  | "index"
  | "polaroid"
  | "notebook"
  | "tag"
  // EPIC: Special Day Post-it Shapes & Decorative Styles — one dedicated
  // silhouette per special-occasion template, never reused by a standard
  // template's `shape` (so this addition can never change how any existing
  // standard design renders — see Note.tsx's shapeClasses).
  | "confetti"
  | "heart"
  | "bloom"
  | "craft"
  | "frost"
  | "diploma"
  | "burst"
  | "ribbon"
  // EPIC 039: the one shape for the "Spor" category — a round, two-tone
  // "football" card. Never reused by a standard/seasonal template's
  // `shape`, exactly like every other occasion-only shape above.
  | "football";

export type NoteAttachment = "none" | "tape" | "pin";

export type NoteFont = "hand" | "sans";

/**
 * EPIC — Kart Yazı Tipi Seçenekleri: an independent, user-chosen typeface
 * for a note's own text — separate from `NoteTemplate.font` above (which
 * is a property of the *template*'s paper design, still read by nothing
 * outside `config/templates.ts`/`TemplatePicker`'s own preview swatches).
 * Stored on the message itself (`NoteData.fontFamily`/`Message.fontFamily`,
 * see features/messages/types.ts), defaulting to `"modern"` for any
 * message that predates this feature — see `layoutCardText` in
 * `lib/cardText.ts`, the one place this and the card's text size come
 * together.
 */
export type NoteTextFontFamily =
  | LegacyTextFont
  // A card font added later: a shipped one ("lora") or an uploaded one ("u-…"), see features/fonts.
  | (string & {});

/** The eight choices every card had before fonts could be added; each has its own tables in the renderers. */
export type LegacyTextFont =
  | "modern"
  | "classic"
  | "handwritten"
  | "typewriter"
  // Weight/spacing variants of the same four families — no new font files.
  | "serif"
  | "mono"
  | "elegant"
  | "bold";

/**
 * The writer's text alignment. `"auto"` (the default, and what every
 * message written before this choice existed has) is the card's own
 * alignment — left on every card but the football disc, which is always
 * centered; the football disc ignores every other value too. Stored on the
 * message (`messages.text_align`, migration 0024), fixed at writing time —
 * a revision changes the text only.
 */
export type NoteTextAlign = "auto" | "left" | "center" | "right";

export type NoteSize = "sm" | "md" | "lg";

/** The MINDOT card's twelve paper colors (config/mindotCards.ts). */
export type CardColorKey =
  | "yellow"
  | "cream"
  | "kraft"
  | "sky"
  | "mint"
  | "pink"
  | "lavender"
  | "peach"
  | "white"
  | "orange"
  | "night"
  | "anthracite";

/** 1:1 or 4:5. */
export type CardFormat = "square" | "portrait";

export type NoteTemplateCategory = "standard" | "seasonal" | "sports";

/**
 * EPIC 039: a closed, small color vocabulary for the "Spor" (sports)
 * category's round two-tone cards — never free text. Two purposes: (1)
 * `Note.tsx`/`lib/sportsBall.ts` map each key to one representative hex so
 * every ball renders consistently, and (2) each key has a translated word
 * in every locale (`Dictionary.write.sportsColorNames`) that builds the
 * card's `aria-label` (e.g. "Sports card — yellow and red") — the only
 * user-facing description of a sports card's identity. A club's real name
 * is never stored on a `NoteTemplate` at all (see config/templates.ts's
 * sports entries) precisely so it can never leak into any UI, accidental
 * console log, or future careless render.
 */
export type SportsColorKey =
  | "yellow"
  | "red"
  | "navy"
  | "black"
  | "white"
  | "green"
  | "maroon"
  | "blue"
  | "orange"
  | "purple";

/**
 * EPIC: Özel Günler İçin Tercih Edilebilir Post-it Tasarımları. A small,
 * optional decorative motif rendered in a template's corner — the one new
 * visual primitive this EPIC adds, on top of the existing paper/shape/
 * attachment/font vocabulary. Kept deliberately tiny and CSS/SVG-only (no
 * image assets): the note's content must always stay the visually dominant
 * element, never the decoration. Undefined for every standard template —
 * unrelated to and independent of `category`/`occasion` below.
 */
export type NoteDecoration =
  | "confetti"
  | "hearts"
  | "florals"
  | "compass"
  | "snowflake"
  | "graduation-cap"
  | "sparkle"
  | "stars";

/**
 * A template is a reusable visual style. Registering a new template — for a
 * seasonal collection, say — is how MINDOT gains a new note design; it never
 * requires a new one-off component or changes to how notes are placed.
 *
 * `category`/`occasion`/`availableFrom`/`availableUntil`/`enabled` let a
 * seasonal template be scheduled or toggled without touching the board or
 * message system — see `isTemplateAvailable` in `config/templates.ts`. A
 * seasonal template does NOT have to be date-scheduled: leaving
 * `availableFrom`/`availableUntil` unset makes it permanently selectable
 * (still grouped as "seasonal" for the write flow's UI, but never
 * time-gated) — see the "Özel Günler" (special-occasion) entries in
 * `config/templates.ts` for real examples of that permanent form, versus
 * `availableFrom`/`availableUntil` still being reserved for a genuinely
 * date-windowed collection in the future.
 */
export interface NoteTemplate {
  id: string;
  name: string;
  paper: NotePaperTone;
  shape: NoteShape;
  attachment: NoteAttachment;
  font: NoteFont;
  decoration?: NoteDecoration;
  category?: NoteTemplateCategory;
  occasion?: string;
  availableFrom?: string;
  availableUntil?: string;
  enabled?: boolean;
  /**
   * EPIC: Özel ve Standart Post-it Görsellerini Gerçek PNG Dosyalarıyla
   * Değiştir. The real designed preview artwork for this template — a
   * `public/images/postits/*.png` path — used by the write flow's
   * TemplatePicker. `imageWidth`/`imageHeight` are the PNG's real intrinsic
   * pixel dimensions, required by next/image for a `public/`-referenced
   * (not statically imported) local image to size itself without
   * stretching or cropping.
   *
   * EPIC 039: optional now — `category: "sports"` templates have no PNG at
   * all (see `primaryColor`/`secondaryColor` below); TemplatePicker
   * branches on `category`/`shape` to render a CSS ball instead of an
   * `<Image>` for those, everything else keeps requiring a real image.
   *
   * EPIC: Kart Tasarımı Fidelity — when a template also sets `contentArea`
   * (below), this `image` is no longer *just* the picker's preview: `Note`
   * itself renders it as the note's real artwork (full card, `object-fit:
   * contain`), with the user's message/author positioned as an HTML overlay
   * inside `contentArea` — see `Note.tsx`'s `isImageBacked` branch. A
   * template with `image` but no `contentArea` is unaffected: `Note` still
   * renders its usual paper/shape/attachment/decoration reconstruction for
   * it, exactly as before, and only TemplatePicker reads `image`.
   */
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  /**
   * EPIC: Kart Tasarımı Fidelity — the rectangle (all four values CSS
   * percentages of the artwork's own box, e.g. `"38%"`) inside `image`
   * where the real PNG's artwork is clean/empty, so the user's message and
   * author line can be overlaid there as real HTML text without covering
   * any decorative element. Located once per template by direct pixel
   * inspection of the artwork (see the EPIC's own analysis), not a guess —
   * a template with a differently-shaped clean area needs its own
   * `contentArea`, never a shared default. Presence of this field is what
   * switches `Note` into the `image`-backed render path; omit it (as every
   * other template currently does) to keep the existing CSS reconstruction.
   */
  contentArea?: { top: string; left: string; width: string; height: string };
  /**
   * Which size range an image-backed template's `contentArea` uses.
   * `"compact"` (the default when omitted) is the small Special Day range,
   * sized for their narrow clean regions; `"spacious"` is for artwork whose
   * clean region is most of the card (the new Standard cards, e.g.
   * "standard-classic"), so text reads at roughly a normal note's size.
   * Every renderer reads it through the one card-text rule
   * (`layoutCardText`, lib/cardText.ts) — so web, share card and PDF never
   * disagree about how big the text is.
   */
  contentTextSize?: "compact" | "spacious";
  /**
   * The artwork itself prints decorative quote marks around the text area
   * ("standard-quote"), so marks the writer typed around the whole message
   * are left out when it is drawn (`noteDisplayContent`,
   * lib/displayContent.ts) — on the board, previews, share images and PDFs
   * alike. Display only; the stored message keeps them.
   */
  decorativeQuoteMarks?: boolean;
  /**
   * EPIC 039: `category: "sports"` only — the round card's two (optionally
   * three, with `accentColor`) panel colors, drawn by
   * `features/notes/lib/sportsBall.ts` and reused identically by both
   * TemplatePicker's picker option and Note.tsx's real-content rendering.
   * See `SportsColorKey`'s doc comment above for why this is a closed
   * color vocabulary rather than free text or a team name.
   */
  primaryColor?: SportsColorKey;
  secondaryColor?: SportsColorKey;
  accentColor?: SportsColorKey;
  /**
   * No longer offered: not selectable for a new card, nor as a change of
   * design. Cards already written with it are drawn exactly as before, and
   * editing one keeps it.
   */
  retired?: boolean;
  /**
   * A flat colored card: `background` under `image` (its paper grain), `ink`
   * for the message and the signature, rounded corners, a soft shadow and the
   * MINDOT mark at the bottom centre. Such a card also sets `contentArea`.
   */
  surface?: { background: string; ink: string };
  /**
   * A design shown under its own picker tab instead of "Standard". Only the
   * picker and the moderation label read it — `category` stays "standard", so
   * the board's search treats these like any standard card.
   */
  collection?: "ataturk";
  /** An Atatürk card's group in its tab; `locale` is the language of the name on it (reforms, principles). */
  ataturk?: { group: "portrait" | "reform" | "principle"; key: string; locale?: Locale };
  /** Which MINDOT card this entry is — what the color and format controls read. */
  mindot?: { color: CardColorKey; format: CardFormat };
}

/**
 * A note is content plus placement. Its `templateId` is the only link to
 * how it's rendered. `language` is optional metadata about the thought's
 * own language — independent of whatever interface language is showing it.
 */
export interface NoteData {
  id: string;
  content: string;
  authorName: string;
  /** Google profile photo URL — only ever set for a non-anonymous note; see features/board's privacy contract. */
  authorImage?: string | null;
  templateId: string;
  size: NoteSize;
  rotation: number;
  position: { top: string; left: string };
  language?: string;
  /** EPIC — Kart Yazı Tipi Seçenekleri: defaults to `"modern"` when absent (e.g. any `NoteData` built before this field existed — sample notes, older call sites) — never left `undefined` all the way down to Note.tsx's own rendering logic. */
  fontFamily?: NoteTextFontFamily;
  /** Absent means `"auto"` — sample notes, older call sites, and board responses cached before the field existed. */
  textAlign?: NoteTextAlign;
  /**
   * MB-01: someone else's words. The card then shows "— {quoteAuthor}" as
   * its main byline and `authorName` as a smaller "shared by" line below
   * it. Absent means the writer's own words — the byline is unchanged.
   */
  isQuote?: boolean;
  /** The quote's author; `null`/absent on a quote means unknown, `""` means not entered yet (the write preview: no author line). Ignored unless `isQuote`. */
  quoteAuthor?: string | null;
}
