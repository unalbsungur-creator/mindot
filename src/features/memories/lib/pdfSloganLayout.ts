import { layoutSlogan, type SloganLayout } from "@/features/sharing/lib/sloganLayout";
import type { PdfBackground } from "../config/pdfBackgrounds";
import { pdfSloganMaxWidth, PDF_SLOGAN_FONT_SIZE_PT } from "./pdfDownloadLayout";

/** Kept a hair inside the measured limit, so react-pdf's own layout never wraps a line `layoutSlogan` said fits. */
const SLOGAN_WIDTH_SAFETY = 0.97;

/**
 * The PDF slogan's size and line breaks on `design`. `measure` is bold Noto
 * Sans with the slogan's letter spacing: fontkit on the server
 * (services/pdfSlogan.ts), a canvas in the browser preview.
 */
export function pdfSloganLayout(design: PdfBackground, slogan: string, measure: (text: string, fontSize: number) => number): SloganLayout {
  return layoutSlogan(slogan, { fontSize: PDF_SLOGAN_FONT_SIZE_PT, maxWidth: pdfSloganMaxWidth(design) * SLOGAN_WIDTH_SAFETY, measure });
}
