"use client";

import { memo, useLayoutEffect, useRef, useState } from "react";
import { getNoteTemplate } from "@/features/notes/config/templates";
import { cn } from "@/lib/cn";
import { pdfDesignFor, type PdfBackground } from "../config/pdfBackgrounds";
import { layoutPdfDownload } from "../lib/pdfDownloadLayout";
import { isPortraitCard, pdfCardBlock } from "../lib/pdfCardBlock";
import { MemoryPage, MEMORY_IMAGE_HEIGHT, MEMORY_IMAGE_SCALE, MEMORY_IMAGE_WIDTH } from "../lib/pdfPage";
import { pdfPageTexts } from "../lib/pdfPreviewModel";
import { pdfSloganLayout } from "../lib/pdfSloganLayout";
import { PREVIEW_FONT_PREFIX } from "./pdfPreviewAssets";
import type { PdfPreview } from "./usePdfPreview";

/**
 * One design's page with the writer's card, drawn in the browser from the
 * download's own tree (lib/pdfPage.tsx + lib/pdfCardBlock.tsx) at its full
 * size, then scaled down to the box. It exists only as DOM on screen: there is
 * no composed file to save, and the layers take no pointer, so a right click
 * or long press finds no image.
 */
export const PdfPagePreview = memo(function PdfPagePreview({
  preview,
  design,
  size,
  className,
}: {
  preview: PdfPreview;
  design: PdfBackground;
  /** Which of the design's two screen-size backgrounds to draw on. */
  size: "thumbnail" | "preview";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { primary, surrounding, language, backing, measureSlogan } = preview;
  const template = getNoteTemplate(primary.templateId);
  const options = { artworkSrc: template.image, backing, fontPrefix: PREVIEW_FONT_PREFIX };
  const texts = pdfPageTexts(primary.createdAt, language);
  const slogan = pdfSloganLayout(design, texts.slogan, measureSlogan);
  const base = pdfCardBlock(primary, surrounding, options);
  const layout = layoutPdfDownload(design, base, { sloganLines: slogan.lines.length, hasDate: Boolean(texts.date) });
  const cardWidth = layout.card.width * MEMORY_IMAGE_SCALE;
  const cardHeight = layout.card.height * MEMORY_IMAGE_SCALE;
  const block = pdfCardBlock(primary, surrounding, { ...options, scale: cardWidth / base.width });

  return (
    <div ref={ref} aria-hidden="true" className={cn("relative w-full select-none overflow-hidden [-webkit-touch-callout:none]", className)} style={{ aspectRatio: "2 / 3" }}>
      <div
        className="pointer-events-none absolute left-0 top-0 [&_*]:pointer-events-none [&_img]:max-w-none"
        style={{
          width: MEMORY_IMAGE_WIDTH,
          height: MEMORY_IMAGE_HEIGHT,
          transformOrigin: "top left",
          transform: `scale(${width / MEMORY_IMAGE_WIDTH})`,
          visibility: width ? "visible" : "hidden",
          // Satori starts from these; the page around the preview must not reach in.
          color: "#000",
          fontSize: 16,
          fontWeight: 400,
          lineHeight: "normal",
          letterSpacing: "normal",
          textAlign: "left",
          fontVariantLigatures: "none",
          textRendering: "geometricPrecision",
        }}
      >
        <MemoryPage
          design={design}
          backgroundSrc={pdfDesignFor(design, isPortraitCard(primary.templateId))[size]}
          card={
            // The raster's twin: the block's own box (anything past it is cut off), stretched to the card's place.
            <div style={{ position: "absolute", display: "flex", left: layout.card.left * MEMORY_IMAGE_SCALE, top: layout.card.top * MEMORY_IMAGE_SCALE, width: cardWidth, height: cardHeight }}>
              <div style={{ display: "flex", flexShrink: 0, overflow: "hidden", width: block.width, height: block.height, transformOrigin: "top left", transform: `scale(${cardWidth / block.width}, ${cardHeight / block.height})` }}>
                {block.element}
              </div>
            </div>
          }
          slogan={slogan}
          date={texts.date}
          domain={texts.domain}
          layout={layout}
          fontPrefix={PREVIEW_FONT_PREFIX}
        />
      </div>
    </div>
  );
});
