import { ImageResponse } from "next/og";
import { isLineByLine, plainCardText } from "@/features/notes/lib/lineText";
import { getNoteTemplate } from "@/features/notes/config/templates";
import { quoteBylineLines, type QuoteBylineLines } from "@/features/notes/lib/quoteByline";
import { matchBrowserLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/translations";
import type { NoteTextAlign, NoteTextFontFamily } from "@/features/notes/types";
import { PDF_COLORS, PDF_PAPER_COLORS } from "@/features/memories/services/pdfPalette";
import { ensurePdfMeasureFontsLoaded } from "@/features/memories/services/pdfTextMeasure";
import type { FrameTemplate } from "@/features/memories/config/frameTemplates";
import type { ShareFormat } from "../types";
import type { BrandTagline } from "../lib/shareCardData";
import { layoutWallCards, wallLayoutMetrics, type WallFormat } from "../lib/wallLayout";
import { BrandLockup, logoToneFor, MemorySeal, MemoryWatermark } from "./brandMarkSatori";
import { cardBackingFor, cardBackingStyle, type CardBacking } from "./cardBacking";
import { loadTemplateArtwork } from "./noteCardArtwork";
import { estimateMemoryCardSize, MemoryNoteCard } from "./noteCardSatori";
import { prepareCardFonts } from "@/features/fonts/server/prepare";
import { BRAND_FONT_FAMILY, loadShareFonts, SHARE_FONT_FAMILY, type LoadedFont } from "./shareFonts";
import { layoutShareSlogan, shareSloganHeight, SloganSatori, type ShareSloganStyle } from "./sloganSatori";
import { getMasterContentRegion, getMasterSafeArea, getMasterTextSlots, loadShareMasterImage, type LoadedMasterImage, type MasterSafeArea } from "./shareMasterImages";

const SURROUNDING_EXCERPT_CHARS = 70;
const SURROUNDING_PER_ROW = 3;
const MAX_SURROUNDING = 6;

export interface ShareCardNote {
  content: string;
  templateId: string;
  /** EPIC — Kart Yazı Tipi Seçenekleri: the writer's own text typeface, threaded through to `MemoryNoteCard` so the generated PNG never disagrees with what `/write`'s preview and `/board` already show for this same message. */
  fontFamily: NoteTextFontFamily;
  /** Absent means "auto". */
  textAlign?: NoteTextAlign;
  authorName: string | null;
  /** MB-01: a quote's byline line, already worded in the note's language (see shareCardData.ts). Absent/`null` means own words — the single "— {authorName}" line. */
  quote?: QuoteBylineLines | null;
  /** `DD.MM.YYYY`, already formatted by the caller (see shareCardData.ts) — this renderer never touches a raw timestamp/UUID/template id. `null`/absent when the writer keeps the date hidden: no date is drawn and the layout closes up. */
  date?: string | null;
  /** The same creation day as an ISO timestamp, for the PDF's long date format. `null`/absent exactly when `date` is. */
  createdAt?: string | null;
}

/**
 * What a share card needs to render — deliberately not `BoardTileMessage`
 * or `MemoryProject` directly, so this renderer never has to know where
 * its input came from (a single public note, a wall-region capture, or a
 * Memory Project's framed output) or re-derive privacy rules itself. The
 * caller (an API route) is responsible for only ever passing data already
 * cleared through `getPublicMessageById`/`resolveCaptureRegion` — see
 * "Branded social sharing" in CLAUDE.md.
 */
export interface ShareCardInput {
  primary: ShareCardNote;
  surrounding?: ShareCardNote[];
  format: ShareFormat;
  /** A Memory Project's chosen frame — omitted for a plain board-note/wall-region share, which uses the default MINDOT navy card style. */
  frame?: FrameTemplate | null;
  /** Optional branded slogan line, in the note's own language — resolved by the caller from the Dictionary, since this renderer has no i18n context of its own. */
  slogan?: string | null;
  /** MB-01: the wordmark's tagline in the note's language (`taglineForLanguage`) — drawn into the master's header, where the artwork used to carry it in Turkish. */
  tagline?: BrandTagline | null;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** A plain-text excerpt of a line-by-line card keeps its lines; other cards' excerpts are unchanged. */
function excerptStyle(content: string): { whiteSpace?: "pre-wrap" } {
  return isLineByLine(content) ? { whiteSpace: "pre-wrap" } : {};
}

function paperColorFor(templateId: string): string {
  const template = getNoteTemplate(templateId);
  return template.surface?.background ?? PDF_PAPER_COLORS[template.paper] ?? PDF_PAPER_COLORS.white;
}

/** A neighbour excerpt's text color: a flat card's own ink, else `fallback`. */
function inkColorFor(templateId: string, fallback: string): string {
  return getNoteTemplate(templateId).surface?.ink ?? fallback;
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

/**
 * Renders one branded "Memory Print" share card as a PNG — the single
 * renderer behind every share entry point (single note, wall region,
 * Memory Project) — see "Branded export architecture" in CLAUDE.md. A
 * separate renderer from `MemoryPdfDocument` only because PDF and
 * raster-image are fundamentally different output targets
 * (`@react-pdf/renderer` vs `next/og`'s Satori-based `ImageResponse`);
 * both read the same `noteTemplates`/`frameTemplates` registries and
 * brand-mark data.
 *
 * Two composition strategies, chosen per format — never two rendering
 * *systems*, just two branches of this one function, both still ending
 * in exactly one `ImageResponse`/`MemoryNoteCard` call site:
 *
 * - **Master background** (`renderWithMasterBackground`): Square and
 *   Story use the approved, fixed design supplied as real artwork —
 *   `public/images/share/mindot-share-{square,story}.png` — as a
 *   full-bleed background image. That artwork already contains the
 *   MINDOT header lockup, tagline, background watermark texture, and
 *   "Aklında kalmasın." + dot footer, so none of those are drawn a
 *   second time; only the note card(s) and the message's own date (the
 *   one piece generic artwork can't contain) are composited on top,
 *   inside a safe area measured directly from the files (see
 *   `shareMasterImages.ts`). Only for the frame-less default share
 *   (`!frame`) — a Memory Project's chosen `frame` still needs its own
 *   palette, which the master art doesn't have variants for.
 * - **Fully-drawn fallback** (`renderFullyDrawnShareCard`): every format
 *   without a master (Print, OG, and any Memory Project `frame`) keeps
 *   the entirely Satori-drawn composition this renderer already had —
 *   unchanged, still the validated design for those cases.
 */
export async function renderShareCard(input: ShareCardInput): Promise<ImageResponse> {
  const master = !input.frame ? await loadShareMasterImage(input.format.id) : null;
  const safeArea = master ? getMasterSafeArea(input.format.id) : null;
  // The measure fonts: `MemoryNoteCard` fits a football card's multi-line text with them.
  const [fonts] = await Promise.all([loadShareFonts([input.primary.fontFamily]), ensurePdfMeasureFontsLoaded()]);
  // EPIC: Special Day Clean Artwork + Share Visual Consistency — loaded
  // once here (never per-render-branch) so both composition strategies
  // below share the exact same artwork bytes Note.tsx itself renders;
  // `undefined` for a non-image-backed template, in which case
  // `MemoryNoteCard` takes its existing CSS/SVG path unchanged.
  const artworkDataUri = (await loadTemplateArtwork(getNoteTemplate(input.primary.templateId))) ?? undefined;
  if (master && safeArea) {
    return renderWithMasterBackground(input, master, safeArea, getMasterContentRegion(input.format.id), fonts, artworkDataUri);
  }
  // A dark frame (the navy ones — the frames whose logo is drawn inverted)
  // would show through a see-through-centre card behind its dark text, so
  // that card gets the board's canvas under it, as in PDF V2. Light and
  // orange frames keep their own colour there (product decision), and
  // without a frame the background already is that canvas.
  const darkFrame = input.frame ? logoToneFor(input.frame.background) === "inverted" : false;
  const backing = darkFrame ? await cardBackingFor(getNoteTemplate(input.primary.templateId)) : null;
  return renderFullyDrawnShareCard(input, fonts, artworkDataUri, backing);
}

function renderWithMasterBackground(
  { primary, surrounding = [], format, slogan, tagline }: ShareCardInput,
  master: LoadedMasterImage,
  safeArea: MasterSafeArea,
  contentRegion: { top: number; bottom: number },
  fonts: LoadedFont[],
  artworkDataUri: string | undefined
): ImageResponse {
  // Positions the master image so only its `contentRegion` slice (a
  // fraction of the *raw file's* own height) is ever visible, before the
  // usual "cover" scale-to-fill is applied — see shareMasterImages.ts's
  // doc comment for why this is necessary for Story specifically (real,
  // literal black bars baked into that file, not a hypothetical). When
  // `contentRegion` is the full frame (`{top:0,bottom:1}`, Square today),
  // this reduces to exactly the same math as a plain `object-fit: cover`
  // would produce — one code path for both, not a special case per format.
  const contentHeightFraction = contentRegion.bottom - contentRegion.top;
  const scaledFullHeight = format.height / contentHeightFraction;
  const scaledFullWidth = scaledFullHeight * (master.width / master.height);
  const masterOffsetY = -contentRegion.top * scaledFullHeight;
  const masterOffsetX = -(scaledFullWidth - format.width) / 2;
  // MB-01: raw-file pixels → output pixels, for the text lines the clean master leaves out.
  const masterScale = scaledFullHeight / master.height;
  const textSlots = getMasterTextSlots(format.id);
  const slotBox = (slot: { centerY: number; height: number }) => {
    const height = slot.height * masterScale * 1.8;
    return { top: masterOffsetY + slot.centerY * masterScale - height / 2, height, fontSize: slot.height * masterScale * 0.92 };
  };

  const heroInsetX = format.width * safeArea.heroInsetX;
  // The slogan above the footer dot: one centred line (or two balanced ones),
  // as wide as the hero column — lib/sloganLayout.ts. Centred on the master's
  // own slogan row; a second line grows the box evenly up and down.
  const sloganBox = (() => {
    if (!textSlots || !slogan) return null;
    const slot = slotBox(textSlots.slogan);
    const fontSize = slot.fontSize * 0.85;
    const style: ShareSloganStyle = { font: "bold", fontFamily: SHARE_FONT_FAMILY, fontWeight: 700, fontSize, letterSpacingEm: 2 / fontSize };
    const layout = layoutShareSlogan(slogan, style, format.width - heroInsetX * 2);
    const height = Math.max(slot.height, shareSloganHeight(layout));
    return { layout, style, top: slot.top + slot.height / 2 - height / 2, height };
  })();
  const heroTop = format.height * safeArea.heroTop;
  // Without a date (the writer keeps it hidden) the card's area reaches down
  // to the slogan, so no empty date row is left behind.
  const dateRowBottom = format.height * safeArea.heroBottom;
  const heroBottom = !primary.date && sloganBox ? Math.max(dateRowBottom, sloganBox.top - format.height * 0.008) : dateRowBottom;
  const rows = chunk(surrounding.slice(0, MAX_SURROUNDING), SURROUNDING_PER_ROW);
  const rowWidth = format.width - heroInsetX * 2;
  const surroundingCardWidth = (rowWidth - (SURROUNDING_PER_ROW - 1) * 16) / SURROUNDING_PER_ROW;
  const sectionGap = format.width * 0.04;
  const surroundingReserve = rows.length > 0 ? rows.length * (format.width * 0.11) + sectionGap : 0;

  // Same "shrink to guarantee containment" technique as the fallback
  // renderer, bounded by the *measured* safe area instead of a generic
  // margin — plus an explicit 0.85 safety factor on top of that budget.
  // Without it, a card whose natural height exactly equals the available
  // band fills it edge-to-edge with zero breathing room, visually
  // touching the master's own header/footer bands (confirmed: a real
  // rendered case did exactly this before the factor was added) — the
  // fix isn't "make more room" (the measured safe area is already
  // correct), it's "never claim 100% of the room that exists".
  const availableCardHeight = Math.max(format.width * 0.15, (heroBottom - heroTop - surroundingReserve) * 0.85);
  let cardWidth = format.width * (1 - safeArea.heroInsetX * 2) * 0.86;
  let cardSize = estimateMemoryCardSize(primary.templateId, primary.content, cardWidth, primary.fontFamily);
  if (cardSize.height > availableCardHeight) {
    cardWidth *= availableCardHeight / cardSize.height;
    cardSize = estimateMemoryCardSize(primary.templateId, primary.content, cardWidth, primary.fontFamily);
  }

  return new ImageResponse(
    (
      <div style={{ position: "relative", width: format.width, height: format.height, display: "flex", overflow: "hidden", fontFamily: SHARE_FONT_FAMILY }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- server-generated composite, not an optimizable next/image asset */}
        <img
          src={master.dataUri}
          alt=""
          width={scaledFullWidth}
          height={scaledFullHeight}
          style={{ position: "absolute", top: masterOffsetY, left: masterOffsetX, width: scaledFullWidth, height: scaledFullHeight }}
        />

        <div
          style={{
            position: "absolute",
            left: heroInsetX,
            right: heroInsetX,
            top: heroTop,
            bottom: format.height - heroBottom,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: sectionGap,
          }}
        >
          <MemoryNoteCard content={primary.content} authorName={primary.authorName} quote={primary.quote} templateId={primary.templateId} fontFamily={primary.fontFamily} textAlign={primary.textAlign} rotation={0} width={cardWidth} artworkDataUri={artworkDataUri} />

          {rows.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16, width: rowWidth, opacity: 0.82 }}>
              {rows.map((row, rowIndex) => (
                <div key={rowIndex} style={{ display: "flex", flexDirection: "row", gap: 16, justifyContent: "center" }}>
                  {row.map((note, noteIndex) => (
                    <div
                      key={noteIndex}
                      style={{
                        display: "flex",
                        width: surroundingCardWidth,
                        background: paperColorFor(note.templateId),
                        borderRadius: 12,
                        padding: 16,
                        boxShadow: "0 1px 2px rgba(32,29,24,0.05), 0 2px 6px rgba(32,29,24,0.06)",
                      }}
                    >
                      <span style={{ fontSize: 16, lineHeight: 1.35, color: inkColorFor(note.templateId, PDF_COLORS.ink), ...excerptStyle(note.content) }}>{truncate(plainCardText(note.content), SURROUNDING_EXCERPT_CHARS)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* MB-01: the two lines the clean master no longer carries, in the
            note's language — the tagline under the wordmark (its middle
            phrase in orange, as in the artwork) and the brand slogan above
            the footer dot. */}
        {textSlots && tagline && (
          <div style={{ position: "absolute", left: 0, right: 0, top: slotBox(textSlots.tagline).top, height: slotBox(textSlots.tagline).height, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ display: "flex", gap: slotBox(textSlots.tagline).fontSize * 0.28, fontSize: slotBox(textSlots.tagline).fontSize, fontWeight: 700, color: "#E9ECF1" }}>
              <span>{tagline.lead}</span>
              <span style={{ color: PDF_COLORS.orange }}>{tagline.highlight}</span>
              <span>{tagline.tail}</span>
            </span>
          </div>
        )}
        {sloganBox && (
          <div style={{ position: "absolute", left: 0, right: 0, top: sloganBox.top, height: sloganBox.height, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <SloganSatori layout={sloganBox.layout} style={sloganBox.style} color={PDF_COLORS.navy} />
          </div>
        )}

        {/* The one dynamic piece the master art can't contain — every
            other footer element ("Aklında kalmasın.", the dot) is
            already baked into the master image itself. Placed in the
            real measured gap between the hero area's own bottom and
            where the master's baked-in footer text visually starts —
            NOT below the dot: that only leaves a handful of px at the
            very bottom edge (confirmed by rendering it there first —
            the date collided directly with the dot). */}
        {primary.date && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: heroBottom,
              height: format.height * safeArea.footerTextTop - heroBottom,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{ fontSize: format.width * 0.011, color: PDF_COLORS.inkSoft, letterSpacing: 1 }}>{primary.date}</span>
          </div>
        )}
      </div>
    ),
    { width: format.width, height: format.height, fonts }
  );
}

/**
 * The entirely Satori-drawn composition — a gallery-print layout (warm
 * paper field, generous whitespace, the note rendered as its real
 * shaped/decorated/rotated self via `MemoryNoteCard`, restrained
 * typographic branding). Used for every format without master artwork
 * (Print, OG) and for any Memory Project `frame`, whose own palette the
 * master art has no variant for.
 */
function renderFullyDrawnShareCard(
  { primary, surrounding = [], format, frame, slogan }: ShareCardInput,
  fonts: LoadedFont[],
  artworkDataUri: string | undefined,
  backing: CardBacking
): ImageResponse {
  const backgroundColor = frame?.background ?? PDF_COLORS.canvas;
  const inkColor = frame?.ink ?? PDF_COLORS.ink;
  const logoTone = frame ? logoToneFor(frame.background) : "brand";
  const showFooterLogo = frame?.logoPlacement === "footer";
  const showHeaderLogo = !showFooterLogo;

  // Every proportional constant below is expressed against the canvas's
  // *shorter* edge, not always its width. Square/Story/the Print master
  // are all width <= height, so this is a no-op for them (min == width,
  // unchanged from the original design). It matters for a format this
  // renderer doesn't control the shape of — `/memory/[messageId]/
  // opengraph-image.tsx` reuses this same renderer at the OG convention's
  // 1200x630 (a *wide, short* landscape) — where width-based margins
  // alone once summed to more than the entire canvas height, producing a
  // negative available-height budget that fed straight into
  // `MemoryNoteCard`'s clip-path math as a negative width/height and
  // corrupted the whole render (confirmed: a real, reproducible failure
  // against that exact route, not a hypothetical). Min-edge-based margins
  // keep every format's whitespace *proportionate to what actually fits*.
  const minEdge = Math.min(format.width, format.height);
  const outerPadding = minEdge * 0.08;
  const sloganStyle: ShareSloganStyle = { font: "serif", fontFamily: BRAND_FONT_FAMILY, fontWeight: 600, fontSize: format.width * 0.02 };
  const sloganLayout = slogan ? layoutShareSlogan(slogan, sloganStyle, format.width - outerPadding * 2) : null;
  const headerHeight = minEdge * 0.09;
  const footerHeight = minEdge * (primary.date ? 0.24 : 0.19);
  const sectionGap = minEdge * 0.05;
  const rows = chunk(surrounding.slice(0, MAX_SURROUNDING), SURROUNDING_PER_ROW);
  const rowWidth = format.width - outerPadding * 2;
  const surroundingCardWidth = (rowWidth - (SURROUNDING_PER_ROW - 1) * 16) / SURROUNDING_PER_ROW;
  const surroundingReserve = rows.length > 0 ? rows.length * (minEdge * 0.11) + sectionGap : 0;

  // The card is the hero: sized generously (62% of canvas width) but
  // never so large it could crowd the header/footer/whitespace it needs
  // to read as a print, not a screenshot — `estimateMemoryCardSize`'s
  // height is an exactly linear function of width (every term it adds is
  // itself proportional to the requested width), so a single proportional
  // shrink — not an iterative search — is enough to guarantee the whole
  // card fits inside the space actually available, satisfying "the whole
  // card must always be visible, never cropped" without per-format
  // special-casing. Floored at a small positive fraction of the canvas so
  // even a pathologically short/cramped format degrades to a small,
  // valid card rather than ever reaching zero/negative dimensions again.
  const availableCardHeight = Math.max(
    minEdge * 0.2,
    format.height - outerPadding * 2 - headerHeight - footerHeight - sectionGap * 2 - surroundingReserve
  );
  let cardWidth = format.width * 0.62;
  let cardSize = estimateMemoryCardSize(primary.templateId, primary.content, cardWidth, primary.fontFamily);
  if (cardSize.height > availableCardHeight) {
    cardWidth *= availableCardHeight / cardSize.height;
    cardSize = estimateMemoryCardSize(primary.templateId, primary.content, cardWidth, primary.fontFamily);
  }

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: format.width,
          height: format.height,
          display: "flex",
          flexDirection: "column",
          background: backgroundColor,
          padding: outerPadding,
          fontFamily: SHARE_FONT_FAMILY,
        }}
      >
        {/* EPIC: Premium Memory Print branding, level 1 — a fixed, very
            faint watermark behind everything else. First child so normal
            paint order puts every other element on top of it. */}
        <MemoryWatermark canvasWidth={format.width} tone={logoTone} />

        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: headerHeight }}>
          {showHeaderLogo && <BrandLockup cell={format.width * 0.011} tone={logoTone} inkColor={inkColor} />}
        </div>

        <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: sectionGap }}>
          {backing ? (
            <div style={{ position: "relative", display: "flex", width: cardWidth, height: cardSize.height }}>
              <div style={cardBackingStyle(backing, getNoteTemplate(primary.templateId), cardWidth, cardSize.height)} />
              <MemoryNoteCard
                content={primary.content}
                authorName={primary.authorName}
                quote={primary.quote}
                templateId={primary.templateId}
                fontFamily={primary.fontFamily}
                textAlign={primary.textAlign}
                rotation={0}
                width={cardWidth}
                artworkDataUri={artworkDataUri}
              />
            </div>
          ) : (
            <MemoryNoteCard
              content={primary.content}
              authorName={primary.authorName}
              quote={primary.quote}
              templateId={primary.templateId}
              fontFamily={primary.fontFamily}
              textAlign={primary.textAlign}
              rotation={0}
              width={cardWidth}
              artworkDataUri={artworkDataUri}
            />
          )}

          {rows.length > 0 && (
            // EPIC: "Note + surrounding wall" composition — a receded
            // backdrop, not a second row of equally-weighted cards: lower
            // opacity and a flatter shadow than the hero card so these
            // read as context around the chosen thought, never competing
            // with it (still each note's own real paper color/template).
            <div style={{ display: "flex", flexDirection: "column", gap: 16, width: rowWidth, marginTop: sectionGap * 0.7, opacity: 0.82 }}>
              {rows.map((row, rowIndex) => (
                <div key={rowIndex} style={{ display: "flex", flexDirection: "row", gap: 16, justifyContent: "center" }}>
                  {row.map((note, noteIndex) => (
                    <div
                      key={noteIndex}
                      style={{
                        display: "flex",
                        width: surroundingCardWidth,
                        background: paperColorFor(note.templateId),
                        borderRadius: 12,
                        padding: 16,
                        boxShadow: "0 1px 2px rgba(32,29,24,0.05), 0 2px 6px rgba(32,29,24,0.06)",
                      }}
                    >
                      <span style={{ fontSize: 16, lineHeight: 1.35, color: inkColorFor(note.templateId, PDF_COLORS.ink), ...excerptStyle(note.content) }}>
                        {truncate(plainCardText(note.content), SURROUNDING_EXCERPT_CHARS)}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, height: footerHeight, justifyContent: "flex-end" }}>
          {sloganLayout && <SloganSatori layout={sloganLayout} style={sloganStyle} color={inkColor} opacity={0.9} />}
          <div style={{ display: "flex", width: format.width * 0.014, height: format.width * 0.014, borderRadius: "50%", background: PDF_COLORS.orange }} />
          {primary.date && (
            <span style={{ fontSize: format.width * 0.013, color: inkColor, opacity: 0.55, letterSpacing: 1 }}>{primary.date}</span>
          )}
          {showFooterLogo && <BrandLockup cell={format.width * 0.011} tone={logoTone} inkColor={inkColor} />}
        </div>

        {/* EPIC: Premium Memory Print branding, level 2 — the small
            circular "seal", independent of the main lockup above/below,
            positioned in the canvas's own corner rather than the note's. */}
        <div style={{ position: "absolute", right: outerPadding * 0.6, bottom: outerPadding * 0.6, display: "flex" }}>
          <MemorySeal size={format.width * 0.045} tone={logoTone} ringColor={PDF_COLORS.border} backgroundColor={PDF_COLORS.surface} />
        </div>
      </div>
    ),
    {
      width: format.width,
      height: format.height,
      fonts,
    }
  );
}

const WALL_NOTES_PER_ROW = 2;
const WALL_EXCERPT_CHARS = 90;
const WALL_MAX_NOTES = 6;

export interface WallShareCardNote {
  content: string;
  templateId: string;
}

/**
 * What a personal-wall share card needs — deliberately no avatar image
 * (same call as the note/memory cards above: no external-image fetch
 * inside Satori) and no per-note author line, since the whole card
 * already belongs to one identified person shown once in the header.
 */
export interface WallShareCardInput {
  displayName: string;
  notes: WallShareCardNote[];
  format: ShareFormat;
  slogan?: string | null;
}

/**
 * Renders a personal wall's branded share card — a curated grid of
 * several notes with equal visual weight, not one note+neighbors. A
 * second composition in this same renderer (same `ImageResponse`/Satori
 * infrastructure, same font loading, same `BrandLockup`/`paperColorFor`
 * helpers as `renderShareCard`) rather than a new rendering technology —
 * see "Personal wall sharing" in CLAUDE.md. The caller is responsible for
 * curating `notes` down to a small, deterministic set (see
 * features/profile/lib/curateWallSelection.ts) before this ever runs.
 */
export async function renderWallShareCard({ displayName, notes, format, slogan }: WallShareCardInput): Promise<ImageResponse> {
  const outerPadding = format.width * 0.07;
  const rows = chunk(notes.slice(0, WALL_MAX_NOTES), WALL_NOTES_PER_ROW);
  const rowWidth = format.width - outerPadding * 2;
  const cardWidth = (rowWidth - (WALL_NOTES_PER_ROW - 1) * 20) / WALL_NOTES_PER_ROW;
  // The measure fonts: the slogan's size and line breaks are measured with them.
  const [fonts] = await Promise.all([loadShareFonts(), ensurePdfMeasureFontsLoaded()]);
  const sloganStyle: ShareSloganStyle = { font: "modern", fontFamily: SHARE_FONT_FAMILY, fontWeight: 400, fontSize: 20 };
  const sloganLayout = slogan ? layoutShareSlogan(slogan, sloganStyle, rowWidth) : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: format.width,
          height: format.height,
          display: "flex",
          flexDirection: "column",
          background: PDF_COLORS.navy,
          padding: outerPadding,
          fontFamily: SHARE_FONT_FAMILY,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginBottom: 32 }}>
          <BrandLockup cell={format.width * 0.014} tone="inverted" inkColor={PDF_COLORS.surface} />
          <span style={{ fontSize: 26, color: PDF_COLORS.surface, opacity: 0.9 }}>{displayName}</span>
        </div>

        <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center", gap: 20 }}>
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} style={{ display: "flex", flexDirection: "row", gap: 20, justifyContent: "center" }}>
              {row.map((note, noteIndex) => (
                <div
                  key={noteIndex}
                  style={{
                    display: "flex",
                    width: cardWidth,
                    background: paperColorFor(note.templateId),
                    borderRadius: 16,
                    padding: 22,
                  }}
                >
                  <span style={{ fontSize: 20, lineHeight: 1.4, color: inkColorFor(note.templateId, PDF_COLORS.ink), ...excerptStyle(note.content) }}>
                    {truncate(plainCardText(note.content), WALL_EXCERPT_CHARS)}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginTop: 28 }}>
          {sloganLayout && <SloganSatori layout={sloganLayout} style={sloganStyle} color={PDF_COLORS.surface} opacity={0.75} />}
        </div>
      </div>
    ),
    {
      width: format.width,
      height: format.height,
      fonts,
    }
  );
}

/** One card on the wall share image (V2): what `MemoryNoteCard` needs to draw it as the board does. */
export interface WallShareCardV2Note {
  content: string;
  templateId: string;
  fontFamily: NoteTextFontFamily;
  /** Absent means "auto". */
  textAlign?: NoteTextAlign;
  /**
   * MB-01: a quote still names its author here — the cards carry no
   * sharer line (the owner is in the header), but a quote without its
   * author would read as the owner's own words. Worded in `language`.
   */
  isQuote?: boolean;
  quoteAuthor?: string | null;
  language?: string;
}

export interface WallShareCardV2Input {
  displayName: string;
  /** In display order — the caller picks them (the newest eligible cards); the layout may draw fewer, see wallLayout.ts. */
  notes: WallShareCardV2Note[];
  /** Square (1080×1080) or story (1080×1920) only. */
  format: ShareFormat;
  slogan?: string | null;
}

/**
 * The personal wall's share image drawn with the real cards: every note is
 * `MemoryNoteCard` (its template, artwork, typeface, alignment and line
 * breaks, exactly as on the board), placed by `layoutWallCards` — at most
 * 4 on a square, 8 on a story, in order, one card width, a row as tall as
 * its tallest card, cards dropped from the end rather than drawn narrower
 * than 280px. The owner's name is shown once, in the header; the cards
 * carry no author line. The page is navy, so a see-through-centre card
 * (the two Special Day frames) gets the canvas backing under it, as on a
 * dark frame. Each template's artwork and backing, and the fonts, are
 * loaded once per render.
 *
 * Only the wall share route uses this; the wall's Open Graph image keeps
 * `renderWallShareCard`. Throws on failure — the route falls back to
 * `renderWallShareCard` then.
 */
export async function renderWallShareCardV2({ displayName, notes, format, slogan }: WallShareCardV2Input): Promise<ImageResponse> {
  if (format.id !== "square" && format.id !== "story") throw new Error(`renderWallShareCardV2: unsupported format "${format.id}"`);
  // The measure fonts: card heights (and a football card's text fit) are measured with them.
  await Promise.all([ensurePdfMeasureFontsLoaded(), prepareCardFonts(notes.map((note) => note.fontFamily))]);
  const metrics = wallLayoutMetrics(format.width, format.height);
  const aspects = notes.map((note) => estimateMemoryCardSize(note.templateId, note.content, 1000, note.fontFamily).height / 1000);
  const layout = layoutWallCards(format.id as WallFormat, aspects, metrics);
  const wallSloganStyle: ShareSloganStyle = { font: "modern", fontFamily: SHARE_FONT_FAMILY, fontWeight: 400, fontSize: format.width * 0.018 };
  const sloganLayout = slogan ? layoutShareSlogan(slogan, wallSloganStyle, format.width - metrics.padding * 2) : null;

  const templateIds = [...new Set(layout.cards.map((card) => notes[card.index].templateId))];
  const [fonts, prepared] = await Promise.all([
    loadShareFonts(layout.cards.map((card) => notes[card.index].fontFamily)),
    Promise.all(
      templateIds.map(async (id) => {
        const template = getNoteTemplate(id);
        const [artworkDataUri, backing] = await Promise.all([loadTemplateArtwork(template), cardBackingFor(template)]);
        return [id, { artworkDataUri: artworkDataUri ?? undefined, backing }] as const;
      })
    ),
  ]);
  const byTemplate = new Map(prepared);

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: format.width,
          height: format.height,
          display: "flex",
          flexDirection: "column",
          background: PDF_COLORS.navy,
          fontFamily: SHARE_FONT_FAMILY,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: metrics.padding,
            width: format.width,
            height: metrics.headerHeight,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <BrandLockup cell={format.width * 0.014} tone="inverted" inkColor={PDF_COLORS.surface} />
          <span style={{ fontSize: format.width * 0.026, color: PDF_COLORS.surface, opacity: 0.9 }}>{displayName}</span>
        </div>

        {layout.cards.map((placed) => {
          const note = notes[placed.index];
          const { artworkDataUri, backing } = byTemplate.get(note.templateId)!;
          const template = getNoteTemplate(note.templateId);
          return (
            <div
              key={placed.index}
              style={{ position: "absolute", left: placed.x, top: placed.y, width: placed.width, height: placed.height, display: "flex" }}
            >
              {backing && <div style={cardBackingStyle(backing, template, placed.width, placed.height)} />}
              <MemoryNoteCard
                content={note.content}
                authorName={null}
                quote={note.isQuote ? quoteBylineLines(note.quoteAuthor, getDictionary(matchBrowserLocale(note.language)).quote) : null}
                templateId={note.templateId}
                fontFamily={note.fontFamily}
                textAlign={note.textAlign}
                rotation={0}
                width={placed.width}
                artworkDataUri={artworkDataUri}
              />
            </div>
          );
        })}

        {sloganLayout && (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: format.height - metrics.padding - metrics.footerHeight,
              width: format.width,
              height: metrics.footerHeight,
              display: "flex",
              justifyContent: "center",
              alignItems: "flex-end",
            }}
          >
            <SloganSatori layout={sloganLayout!} style={wallSloganStyle} color={PDF_COLORS.surface} opacity={0.75} />
          </div>
        )}
      </div>
    ),
    { width: format.width, height: format.height, fonts }
  );
}
