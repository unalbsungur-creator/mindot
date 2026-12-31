"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { PdfBackground } from "../config/pdfBackgrounds";
import { PdfPagePreview } from "./PdfPagePreview";
import { enqueuePreview } from "./pdfPreviewAssets";
import type { PdfPreview } from "./usePdfPreview";

/**
 * A design's small picture: the writer's card on it once it has scrolled into
 * view and its turn has come; a pulsing placeholder until then. With nothing
 * to preview (`null`) it is the design's plain thumbnail.
 */
export function PdfBackgroundThumbnail({ background, preview }: { background: PdfBackground; preview: PdfPreview | null | undefined }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || !preview || drawn) return;
    let cancel: (() => void) | null = null;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      if (visible && !cancel) cancel = enqueuePreview(() => setDrawn(true));
      if (!visible && cancel) {
        cancel();
        cancel = null;
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }, [preview, drawn]);

  return (
    <span ref={ref} className="relative block w-full overflow-hidden rounded-sm" style={{ aspectRatio: "2 / 3" }}>
      {preview === null ? (
        <Image src={background.thumbnail} alt="" width={240} height={360} unoptimized className="h-full w-full object-cover" />
      ) : preview && drawn ? (
        <span data-pdf-thumbnail={background.id} className="block">
          <PdfPagePreview preview={preview} design={background} backgroundSrc={background.thumbnail} />
        </span>
      ) : (
        <span className="block h-full w-full bg-navy/10 motion-safe:animate-pulse" />
      )}
    </span>
  );
}
