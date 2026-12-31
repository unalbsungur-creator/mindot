import type { SloganLayout } from "@/features/sharing/lib/sloganLayout";
import type { PdfBackground } from "../config/pdfBackgrounds";
import { PDF_SLOGAN_LETTER_SPACING_EM } from "../lib/pdfDownloadLayout";
import { pdfSloganLayout } from "../lib/pdfSloganLayout";
import { sloganMeasure } from "./pdfTextMeasure";

/**
 * The PDF slogan's size and line breaks on `design` (sharing/lib/sloganLayout.ts):
 * one centred line, shrunk by at most 20% if needed, otherwise two balanced
 * lines. Measured with the Noto Sans Bold renderer.tsx draws it in. Needs the
 * measure fonts loaded (`generateMemoryPdf` does that first).
 */
export function layoutPdfSlogan(design: PdfBackground, slogan: string): SloganLayout {
  return pdfSloganLayout(design, slogan, sloganMeasure("bold", PDF_SLOGAN_LETTER_SPACING_EM));
}
