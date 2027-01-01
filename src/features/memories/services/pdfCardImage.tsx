import { ImageResponse } from "next/og";
import { getNoteTemplate } from "@/features/notes/config/templates";
import type { ShareCardNote } from "@/features/sharing/services/shareCardRenderer";
import { cardBackingFor } from "@/features/sharing/services/cardBacking";
import { loadTemplateArtwork } from "@/features/sharing/services/noteCardArtwork";
import { loadShareFonts } from "@/features/sharing/services/shareFonts";
import { pdfCardBlock } from "../lib/pdfCardBlock";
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
export interface PdfCardImage {
  png: Buffer;
  width: number;
  height: number;
  /** See `pdfCardBlock`: set for a portrait card. */
  squareHeight?: number;
  shadowRoom?: number;
}

/** The card block (lib/pdfCardBlock.tsx) with everything it needs loaded from the server's assets. */
export async function buildPdfCardBlock(primary: ShareCardNote, surrounding: ShareCardNote[], scale = 1) {
  const template = getNoteTemplate(primary.templateId);
  // The measure fonts too: `MemoryNoteCard` fits a football card's multi-line text with them.
  const [fonts, artworkSrc, backing] = await Promise.all([
    loadShareFonts([primary.fontFamily]),
    loadTemplateArtwork(template),
    cardBackingFor(template),
    ensurePdfMeasureFontsLoaded(),
  ]);
  return { ...pdfCardBlock(primary, surrounding, { scale, artworkSrc, backing }), fonts };
}

export async function renderPdfCardImage(primary: ShareCardNote, surrounding: ShareCardNote[], scale = 1): Promise<PdfCardImage> {
  const { element, width, height, squareHeight, shadowRoom, fonts } = await buildPdfCardBlock(primary, surrounding, scale);
  const image = new ImageResponse(element, { width, height, fonts });
  return { png: Buffer.from(await image.arrayBuffer()), width, height, squareHeight, shadowRoom };
}
