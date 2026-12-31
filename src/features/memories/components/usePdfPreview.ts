"use client";

import { useEffect, useState } from "react";
import type { CardBacking } from "@/features/sharing/services/cardBackingStyle";
import { getPdfPreviewData, type PdfPreviewData } from "../preview-actions";
import { canvasSloganMeasure, loadPreviewFonts, previewCardBacking } from "./pdfPreviewAssets";

export interface PdfPreview extends PdfPreviewData {
  backing: CardBacking;
  measureSlogan: (text: string, fontSize: number) => number;
}

/** `undefined` while loading, `null` when there is nothing to draw (the picker then shows the plain designs). */
export function usePdfPreview(projectId: string): PdfPreview | null | undefined {
  const [preview, setPreview] = useState<PdfPreview | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await getPdfPreviewData(projectId);
      let next: PdfPreview | null = null;
      if (data) {
        const [backing] = await Promise.all([previewCardBacking(data.primary.templateId), loadPreviewFonts(data.primary.fontFamily)]);
        next = { ...data, backing, measureSlogan: canvasSloganMeasure() };
      }
      if (!cancelled) setPreview(next);
    })().catch(() => {
      if (!cancelled) setPreview(null);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  return preview;
}
