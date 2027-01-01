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
import { cardShareLayout, wallShareLayout, type ShareLayout } from "../lib/shareDesign";
import { layoutWallCards, MAX_WALL_CARDS, type WallFormat } from "../lib/wallLayout";
import type { LogoTagline } from "../lib/shareCardData";
import { brandedImage, loadCardShadow, placedCard } from "./brandedShare";
import { BrandLockup, logoToneFor, MemorySeal, MemoryWatermark } from "./brandMarkSatori";
import { cardBackingFor, cardBackingStyle, type CardBacking } from "./cardBacking";
import { loadTemplateArtwork } from "./noteCardArtwork";
import { estimateMemoryCardSize, MemoryNoteCard } from "./noteCardSatori";
import { prepareCardFonts } from "@/features/fonts/server/prepare";
import { BRAND_FONT_FAMILY, loadShareFonts, SHARE_FONT_FAMILY, type LoadedFont } from "./shareFonts";
import { layoutShareSlogan, SloganSatori, type ShareSloganStyle } from "./sloganSatori";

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
  /** `logoTaglineForLanguage` of the same note. */
  logoTagline?: LogoTagline | null;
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
 * Renders one share card as a PNG — the single renderer behind every share
 * entry point (single note, wall region, Memory Project) — see "Branded
 * export architecture" in CLAUDE.md. A separate renderer from
 * `MemoryPdfDocument` only because PDF and raster-image are fundamentally
 * different output targets (`@react-pdf/renderer` vs `next/og`'s
 * Satori-based `ImageResponse`); both read the same
 * `noteTemplates`/`frameTemplates` registries and brand-mark data.
 *
 * Two compositions, both drawing the card with `MemoryNoteCard`:
 *
 * - **The share design** (`renderBrandedShareCard`, lib/shareDesign.ts): the
 *   free Square and Story images and the link previews, on the prepared
 *   background picture.
 * - **Fully drawn** (`renderFullyDrawnShareCard`): the print master and any
 *   Memory Project `frame` — what the PDF and JPG downloads are made from.
 */
export async function renderShareCard(input: ShareCardInput): Promise<ImageResponse> {
  const layout = input.frame ? null : cardShareLayout(input.format.id);
  // The measure fonts: `MemoryNoteCard` fits a football card's multi-line text with them.
  const [fonts] = await Promise.all([loadShareFonts([input.primary.fontFamily]), ensurePdfMeasureFontsLoaded()]);
  // EPIC: Special Day Clean Artwork + Share Visual Consistency — loaded
  // once here (never per-render-branch) so both compositions share the exact
  // same artwork bytes Note.tsx itself renders; `undefined` for a
  // non-image-backed template, in which case `MemoryNoteCard` takes its
  // existing CSS/SVG path unchanged.
  const artworkDataUri = (await loadTemplateArtwork(getNoteTemplate(input.primary.templateId))) ?? undefined;
  if (layout) return renderBrandedShareCard(input, layout, fonts, artworkDataUri);
  // A dark frame (the navy ones — the frames whose logo is drawn inverted)
  // would show through a see-through-centre card behind its dark text, so
  // that card gets the board's canvas under it, as in PDF V2. Light and
  // orange frames keep their own colour there (product decision), and
  // without a frame the background already is that canvas.
  const darkFrame = input.frame ? logoToneFor(input.frame.background) === "inverted" : false;
  const backing = darkFrame ? await cardBackingFor(getNoteTemplate(input.primary.templateId)) : null;
  return renderFullyDrawnShareCard(input, fonts, artworkDataUri, backing);
}

/** The card as large as the panel's card area allows, with the wall-region excerpts under it when there are any. */
async function renderBrandedShareCard(
  { primary, surrounding = [], slogan, logoTagline }: ShareCardInput,
  layout: ShareLayout,
  fonts: LoadedFont[],
  artworkDataUri: string | undefined
): Promise<ImageResponse> {
  const area = layout.cards;
  const rows = chunk(surrounding.slice(0, MAX_SURROUNDING), SURROUNDING_PER_ROW);
  const gap = area.width * 0.025;
  const rowHeight = area.height * 0.1;
  const reserve = rows.length * (rowHeight + gap);
  const aspect = estimateMemoryCardSize(primary.templateId, primary.content, 1000, primary.fontFamily).height / 1000;
  const width = Math.min(area.width, (area.height - reserve) / aspect);
  const { height } = estimateMemoryCardSize(primary.templateId, primary.content, width, primary.fontFamily);
  const top = area.y + (area.height - reserve - height) / 2;
  const chipWidth = (area.width - (SURROUNDING_PER_ROW - 1) * gap) / SURROUNDING_PER_ROW;
  const [backing, shadow] = await Promise.all([cardBackingFor(getNoteTemplate(primary.templateId)), loadCardShadow()]);

  return brandedImage({
    layout,
    fonts,
    slogan,
    logoTagline,
    date: primary.date,
    children: (
      <div style={{ position: "absolute", left: 0, top: 0, width: layout.width, height: layout.height, display: "flex" }}>
        {placedCard({
          key: "card",
          templateId: primary.templateId,
          x: area.x + (area.width - width) / 2,
          y: top,
          width,
          height,
          backing,
          shadow,
          children: (
            <MemoryNoteCard content={primary.content} authorName={primary.authorName} quote={primary.quote} templateId={primary.templateId} fontFamily={primary.fontFamily} textAlign={primary.textAlign} rotation={0} width={width} artworkDataUri={artworkDataUri} withoutBoxShadow />
          ),
        })}
        {rows.map((row, rowIndex) => (
          <div
            key={rowIndex}
            style={{ position: "absolute", left: area.x, top: area.y + area.height - reserve + rowIndex * (rowHeight + gap) + gap, width: area.width, height: rowHeight, display: "flex", justifyContent: "center", gap, opacity: 0.85 }}
          >
            {row.map((note, noteIndex) => (
              <div key={noteIndex} style={{ display: "flex", width: chipWidth, height: rowHeight, overflow: "hidden", background: paperColorFor(note.templateId), borderRadius: 10, padding: 10 }}>
                <span style={{ fontSize: rowHeight * 0.17, lineHeight: 1.3, color: inkColorFor(note.templateId, PDF_COLORS.ink), ...excerptStyle(note.content) }}>{truncate(plainCardText(note.content), SURROUNDING_EXCERPT_CHARS)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    ),
  });
}

/**
 * The entirely Satori-drawn composition — a gallery-print layout (warm
 * paper field, generous whitespace, the note rendered as its real
 * shaped/decorated/rotated self via `MemoryNoteCard`, restrained
 * typographic branding). Used for the print master and for any Memory
 * Project `frame`, which keeps its own palette.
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

const WALL_EXCERPT_CHARS = 90;

export interface WallShareCardNote {
  content: string;
  templateId: string;
}

/**
 * What the plain wall image needs — deliberately no avatar image (same call
 * as the note/memory cards above: no external-image fetch inside Satori) and
 * no per-note author line, since the whole image already belongs to one
 * identified person whose name is shown once.
 */
export interface WallShareCardInput {
  displayName: string;
  notes: WallShareCardNote[];
  format: ShareFormat;
  slogan?: string | null;
  /** `logoTaglineForLanguage` of the same note. */
  logoTagline?: LogoTagline | null;
}

/**
 * The wall image with plain text excerpts instead of the real cards, on the
 * same design — what the wall routes fall back to if
 * `renderWallShareCardV2` fails.
 */
export async function renderWallShareCard({ displayName, notes, format, slogan, logoTagline }: WallShareCardInput): Promise<ImageResponse> {
  const layout = wallShareLayout(format.id);
  if (!layout) throw new Error(`renderWallShareCard: unsupported format "${format.id}"`);
  const fonts = await loadShareFonts();
  const area = layout.cards;
  const shown = notes.slice(0, MAX_WALL_CARDS[format.id as WallFormat]);
  const gap = layout.panel.width * 0.025;
  const columns = shown.length > 1 ? 2 : 1;
  const rows = Math.ceil(shown.length / columns);
  const width = (area.width - gap * (columns - 1)) / columns;
  const height = Math.min(width, (area.height - gap * (rows - 1)) / rows);
  const top = area.y + (area.height - rows * height - gap * (rows - 1)) / 2;

  return brandedImage({
    layout,
    fonts,
    slogan,
    logoTagline,
    name: displayName,
    children: (
      <div style={{ position: "absolute", left: 0, top: 0, width: layout.width, height: layout.height, display: "flex" }}>
        {shown.map((note, index) => (
          <div
            key={index}
            style={{
              position: "absolute",
              left: area.x + (index % columns) * (width + gap),
              top: top + Math.floor(index / columns) * (height + gap),
              width,
              height,
              display: "flex",
              overflow: "hidden",
              background: paperColorFor(note.templateId),
              borderRadius: 14,
              padding: 18,
            }}
          >
            <span style={{ fontSize: 20, lineHeight: 1.4, color: inkColorFor(note.templateId, PDF_COLORS.ink), ...excerptStyle(note.content) }}>
              {truncate(plainCardText(note.content), WALL_EXCERPT_CHARS)}
            </span>
          </div>
        ))}
      </div>
    ),
  });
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
  /** Square (1080×1080), story (1080×1920) or the link preview (`og`, 1200×630). */
  format: ShareFormat;
  slogan?: string | null;
  /** `logoTaglineForLanguage` of the same note. */
  logoTagline?: LogoTagline | null;
}

/**
 * The personal wall's image drawn with the real cards: every note is
 * `MemoryNoteCard` (its template, artwork, typeface, alignment and line
 * breaks, exactly as on the board), placed whole by `layoutWallCards` — at
 * most 6 on a square, 8 on a story, 4 on the link preview, in order, one
 * card width, in the grid that makes them largest. The owner's name is shown
 * once; the cards carry no author line. The page is navy, so a
 * see-through-centre card (the two Special Day frames) gets the canvas
 * backing under it. Each template's artwork and backing, and the fonts, are
 * loaded once per render.
 *
 * Throws on failure — the caller falls back to `renderWallShareCard`.
 */
export async function renderWallShareCardV2({ displayName, notes, format, slogan, logoTagline }: WallShareCardV2Input): Promise<ImageResponse> {
  const layout = wallShareLayout(format.id);
  if (!layout) throw new Error(`renderWallShareCardV2: unsupported format "${format.id}"`);
  // The measure fonts: card heights (and a football card's text fit) are measured with them.
  await Promise.all([ensurePdfMeasureFontsLoaded(), prepareCardFonts(notes.map((note) => note.fontFamily))]);
  const aspects = notes.map((note) => estimateMemoryCardSize(note.templateId, note.content, 1000, note.fontFamily).height / 1000);
  const grid = layoutWallCards(format.id as WallFormat, aspects, layout.cards, layout.panel.width * 0.025);

  const templateIds = [...new Set(grid.cards.map((card) => notes[card.index].templateId))];
  const [shadow, fonts, prepared] = await Promise.all([
    loadCardShadow(),
    loadShareFonts(grid.cards.map((card) => notes[card.index].fontFamily)),
    Promise.all(
      templateIds.map(async (id) => {
        const template = getNoteTemplate(id);
        const [artworkDataUri, backing] = await Promise.all([loadTemplateArtwork(template), cardBackingFor(template)]);
        return [id, { artworkDataUri: artworkDataUri ?? undefined, backing }] as const;
      })
    ),
  ]);
  const byTemplate = new Map(prepared);

  return brandedImage({
    layout,
    fonts,
    slogan,
    logoTagline,
    name: displayName,
    children: (
      <div style={{ position: "absolute", left: 0, top: 0, width: layout.width, height: layout.height, display: "flex" }}>
        {grid.cards.map((placed) => {
          const note = notes[placed.index];
          const { artworkDataUri, backing } = byTemplate.get(note.templateId)!;
          return placedCard({
            key: placed.index,
            templateId: note.templateId,
            x: placed.x,
            y: placed.y,
            width: placed.width,
            height: placed.height,
            backing,
            shadow,
            children: (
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
                withoutBoxShadow
              />
            ),
          });
        })}
      </div>
    ),
  });
}
