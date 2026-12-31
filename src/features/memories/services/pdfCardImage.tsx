import { ImageResponse } from "next/og";
import { isLineByLine, plainCardText } from "@/features/notes/lib/lineText";
import { getNoteTemplate } from "@/features/notes/config/templates";
import type { ShareCardNote } from "@/features/sharing/services/shareCardRenderer";
import { cardBackingFor, cardBackingStyle } from "@/features/sharing/services/cardBacking";
import { estimateMemoryCardSize, loadTemplateArtwork, MemoryNoteCard } from "@/features/sharing/services/noteCardSatori";
import { loadShareFonts, SHARE_FONT_FAMILY } from "@/features/sharing/services/shareFonts";
import { PDF_COLORS, PDF_PAPER_COLORS } from "./pdfPalette";
import { ensurePdfMeasureFontsLoaded } from "./pdfTextMeasure";

/**
 * PDF Download V2 — the one raster on the page: the note card itself, plus
 * (for a `note_with_surrounding` capture) a row of its tile neighbours'
 * excerpts, on a transparent background. Everything around it — background,
 * logo, metadata — is drawn as vectors by `renderer.tsx`.
 *
 * The card is `MemoryNoteCard`, the exact Satori component the share image
 * uses (imported, not modified), so the PDF card is the same card as the
 * share image's: image-backed artwork, the two-tone sports ball, emoji. That
 * is why the card is still rasterized rather than redrawn with react-pdf
 * primitives (see renderer.tsx's note on `noteCardPdf.tsx`).
 *
 * Kept small on purpose: the card is rendered at 720px wide (≈144 DPI at
 * its printed size) on a canvas only as large as the card block, instead
 * of the old full 1440×1800 page raster.
 */
export const PDF_CARD_RENDER_WIDTH = 720;

const SURROUNDING_PER_ROW = 3;
const MAX_SURROUNDING = 6;
const SURROUNDING_EXCERPT_CHARS = 64;
const SURROUNDING_GAP = 18;
const SURROUNDING_CHIP_HEIGHT = 128;
const BLOCK_GAP = 44;
export interface PdfCardImage {
  png: Buffer;
  width: number;
  height: number;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** Same mapping the share image uses for neighbour excerpts: the template's paper tone. */
function paperColorFor(templateId: string): string {
  return PDF_PAPER_COLORS[getNoteTemplate(templateId).paper] ?? PDF_PAPER_COLORS.white;
}

/**
 * The card block's element tree and size. `scale` 1 is the PDF's raster; the
 * image download draws the same block larger (everything here is
 * proportional), so it stays sharp at its higher resolution.
 */
export async function buildPdfCardBlock(primary: ShareCardNote, surrounding: ShareCardNote[], scale = 1) {
  const cardWidth = Math.round(PDF_CARD_RENDER_WIDTH * scale);
  const gap = SURROUNDING_GAP * scale;
  const chipHeight = SURROUNDING_CHIP_HEIGHT * scale;
  const blockGap = BLOCK_GAP * scale;
  const { height: cardHeight } = estimateMemoryCardSize(primary.templateId, primary.content, cardWidth, primary.fontFamily);
  const neighbours = surrounding.slice(0, MAX_SURROUNDING);
  const rows: ShareCardNote[][] = [];
  for (let i = 0; i < neighbours.length; i += SURROUNDING_PER_ROW) rows.push(neighbours.slice(i, i + SURROUNDING_PER_ROW));

  // Wider than the card only when there is a neighbour row to lay out — a lone
  // card gets a canvas exactly its own width, so it can fill the page's frame.
  const width = rows.length > 0 ? Math.round(cardWidth * 1.3) : cardWidth;
  const chipWidth = (width - (SURROUNDING_PER_ROW - 1) * gap) / SURROUNDING_PER_ROW;
  const rowsHeight = rows.length > 0 ? blockGap + rows.length * chipHeight + (rows.length - 1) * gap : 0;
  const height = cardHeight + rowsHeight;

  const template = getNoteTemplate(primary.templateId);
  // The measure fonts too: `MemoryNoteCard` fits a football card's multi-line text with them.
  const [fonts, artworkDataUri, backing] = await Promise.all([
    loadShareFonts(),
    loadTemplateArtwork(template),
    cardBackingFor(template),
    ensurePdfMeasureFontsLoaded(),
  ]);
  const card = (
    <MemoryNoteCard
      content={primary.content}
      authorName={primary.authorName}
      quote={primary.quote}
      templateId={primary.templateId}
      fontFamily={primary.fontFamily}
      textAlign={primary.textAlign}
      rotation={0}
      width={cardWidth}
      artworkDataUri={artworkDataUri ?? undefined}
    />
  );

  const element = (
      <div style={{ width, height, display: "flex", flexDirection: "column", alignItems: "center", fontFamily: SHARE_FONT_FAMILY }}>
        {backing ? (
          <div style={{ position: "relative", display: "flex", width: cardWidth, height: cardHeight }}>
            <div style={cardBackingStyle(backing, template, cardWidth, cardHeight)} />
            {card}
          </div>
        ) : (
          card
        )}
        {rows.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap, marginTop: blockGap, width }}>
            {rows.map((row, rowIndex) => (
              <div key={rowIndex} style={{ display: "flex", gap, justifyContent: "center" }}>
                {row.map((note, noteIndex) => (
                  <div
                    key={noteIndex}
                    style={{
                      display: "flex",
                      width: chipWidth,
                      height: chipHeight,
                      overflow: "hidden",
                      background: paperColorFor(note.templateId),
                      borderRadius: 10 * scale,
                      padding: 18 * scale,
                      opacity: 0.9,
                    }}
                  >
                    <span style={{ fontSize: 20 * scale, lineHeight: 1.35, color: PDF_COLORS.ink, ...(isLineByLine(note.content) ? { whiteSpace: "pre-wrap" } : {}) }}>{truncate(plainCardText(note.content), SURROUNDING_EXCERPT_CHARS)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
  );

  return { element, width, height, fonts };
}

export async function renderPdfCardImage(primary: ShareCardNote, surrounding: ShareCardNote[], scale = 1): Promise<PdfCardImage> {
  const { element, width, height, fonts } = await buildPdfCardBlock(primary, surrounding, scale);
  const image = new ImageResponse(element, { width, height, fonts });
  return { png: Buffer.from(await image.arrayBuffer()), width, height };
}
