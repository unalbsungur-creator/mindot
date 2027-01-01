import type { NoteTemplate } from "@/features/notes/types";
import { decodePng, type DecodedPng } from "@/lib/assets/png";
import { cardBackingFromAlpha, type CardBacking } from "./cardBackingStyle";
import { isImageBacked } from "./noteCardSatori";
import { readPublicAsset } from "./publicAsset";

export { cardBackingStyle, type CardBacking } from "./cardBackingStyle";

/**
 * A few image-backed cards (celebration-spark, congratulations-note) are
 * decorative frames with a genuinely transparent centre, designed to be read
 * over the board's light canvas. On a dark page (the PDF V2 navy, a dark
 * frame) their dark text would sit on that colour, so such a card gets the
 * board's canvas tone drawn *under* it — the card itself is untouched, and
 * its opaque frame still covers the backing at the edges, exactly as it
 * covers the board.
 *
 * Measured on the artwork's own alpha (once per template per isolate), not
 * listed by id: the centre of `contentArea` must be transparent. A frame
 * whose edges are opaque gets a backing the size of the whole card; anything
 * else only behind its `contentArea`, so the backing can never show around a
 * card's own outline. Every other card — opaque paper — gets none.
 *
 * Shared by every Satori renderer that puts `MemoryNoteCard` on something
 * other than the board's canvas: the PDF V2 card image and the framed share
 * image (`renderFullyDrawnShareCard`).
 */
const backingCache = new Map<string, Promise<CardBacking>>();

function alphaAt(png: DecodedPng, fx: number, fy: number): number {
  const x = Math.min(png.header.width - 1, Math.max(0, Math.round(fx * png.header.width)));
  const y = Math.min(png.header.height - 1, Math.max(0, Math.round(fy * png.header.height)));
  return png.rgba[(y * png.header.width + x) * 4 + 3];
}

export function cardBackingFor(template: NoteTemplate): Promise<CardBacking> {
  // A flat card's image is only its paper grain: the card paints its own color.
  if (!isImageBacked(template) || template.surface) return Promise.resolve(null);
  let cached = backingCache.get(template.id);
  if (!cached) {
    cached = readPublicAsset(template.image!).then((bytes) => {
      const png = decodePng(Buffer.from(bytes));
      return cardBackingFromAlpha(template, (fx, fy) => alphaAt(png, fx, fy));
    });
    cached.catch(() => backingCache.delete(template.id));
    backingCache.set(template.id, cached);
  }
  return cached;
}
