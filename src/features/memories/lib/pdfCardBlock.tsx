import { getNoteTemplate } from "@/features/notes/config/templates";
import { CARD_BASELINE_WIDTH } from "@/features/notes/lib/cardText";
import { isLineByLine, plainCardText } from "@/features/notes/lib/lineText";
import { cardBackingStyle, type CardBacking } from "@/features/sharing/services/cardBackingStyle";
import { estimateMemoryCardSize, MemoryNoteCard } from "@/features/sharing/services/noteCardSatori";
import { SHARE_FONT_FAMILY } from "@/features/sharing/services/shareFontFiles";
import type { ShareCardNote } from "@/features/sharing/services/shareCardRenderer";
import { PDF_COLORS, PDF_PAPER_COLORS } from "../services/pdfPalette";

/**
 * The PDF page's card block as an element tree — no server imports, so the
 * download (services/pdfCardImage.tsx rasterizes it) and the browser preview
 * (components/PdfPagePreview.tsx draws it in the DOM) use the same one.
 */
export const PDF_CARD_RENDER_WIDTH = 720;

const SURROUNDING_PER_ROW = 3;
const MAX_SURROUNDING = 6;
const SURROUNDING_EXCERPT_CHARS = 64;
const SURROUNDING_GAP = 18;
const SURROUNDING_CHIP_HEIGHT = 128;
const BLOCK_GAP = 44;
function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** Same mapping the share image uses for neighbour excerpts: the template's paper tone. */
function paperColorFor(templateId: string): string {
  const template = getNoteTemplate(templateId);
  return template.surface?.background ?? PDF_PAPER_COLORS[template.paper] ?? PDF_PAPER_COLORS.white;
}

/** A 4:5 image card — the only shape the page's frame is stretched for (config/pdfBackgrounds.ts). */
export function isPortraitCard(templateId: string): boolean {
  const { contentArea, imageWidth, imageHeight } = getNoteTemplate(templateId);
  return Boolean(contentArea && imageWidth && imageHeight && imageHeight * 4 === imageWidth * 5);
}

/**
 * `scale` 1 is the PDF's raster; the image download and the preview draw the
 * same block at their own size (everything here is proportional).
 */
export function pdfCardBlock(
  primary: ShareCardNote,
  surrounding: ShareCardNote[],
  { scale = 1, artworkSrc, backing = null, fontPrefix = "" }: { scale?: number; artworkSrc?: string | null; backing?: CardBacking; fontPrefix?: string } = {}
) {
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
  // Room for a flat card's soft shadow: the raster would otherwise cut it off
  // at the card's edge and leave square-looking corners.
  const template = getNoteTemplate(primary.templateId);
  const shadowRoom = template.surface ? Math.round((cardWidth * 8) / CARD_BASELINE_WIDTH) : 0;
  const width = rows.length > 0 ? Math.round(cardWidth * 1.3) : cardWidth + 2 * shadowRoom;
  const chipWidth = (width - (SURROUNDING_PER_ROW - 1) * gap) / SURROUNDING_PER_ROW;
  const rowsHeight = rows.length > 0 ? blockGap + rows.length * chipHeight + (rows.length - 1) * gap : 0;
  const height = cardHeight + 2 * shadowRoom + rowsHeight;

  const card = (
    <MemoryNoteCard
      content={primary.content}
      authorName={primary.authorName}
      quote={primary.quote}
      templateId={primary.templateId}
      fontFamily={primary.fontFamily}
      textAlign={primary.textAlign}
      fontPrefix={fontPrefix}
      rotation={0}
      width={cardWidth}
      artworkDataUri={artworkSrc ?? undefined}
    />
  );

  const element = (
      <div style={{ width, height, display: "flex", flexDirection: "column", alignItems: "center", fontFamily: `${fontPrefix}${SHARE_FONT_FAMILY}` }}>
        {backing ? (
          <div style={{ position: "relative", display: "flex", width: cardWidth, height: cardHeight }}>
            <div style={cardBackingStyle(backing, template, cardWidth, cardHeight)} />
            {card}
          </div>
        ) : shadowRoom ? (
          <div style={{ display: "flex", padding: shadowRoom }}>{card}</div>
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
                    <span style={{ fontSize: 20 * scale, lineHeight: 1.35, color: getNoteTemplate(note.templateId).surface?.ink ?? PDF_COLORS.ink, ...(isLineByLine(note.content) ? { whiteSpace: "pre-wrap" } : {}) }}>{truncate(plainCardText(note.content), SURROUNDING_EXCERPT_CHARS)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
  );

  // The block with a square card in this one's place, for the page layout (lib/pdfDownloadLayout.ts).
  const squareHeight = isPortraitCard(primary.templateId) ? height - (cardHeight - cardWidth) : undefined;

  return { element, width, height, squareHeight, shadowRoom: rows.length > 0 ? 0 : shadowRoom };
}
