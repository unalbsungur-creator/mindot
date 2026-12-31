import type { ReactNode } from "react";
import { SHARE_FONT_FAMILY } from "@/features/sharing/services/shareFontFiles";
import type { SloganLayout } from "@/features/sharing/lib/sloganLayout";
import type { PdfBackground, PdfBackgroundPalette } from "../config/pdfBackgrounds";
import { PDF_SLOGAN_LETTER_SPACING_EM, PDF_SLOGAN_LINE_HEIGHT, V2_PAGE_HEIGHT_PT, V2_PAGE_WIDTH_PT, type PdfDownloadLayout } from "./pdfDownloadLayout";

/**
 * The unframed memory page as the image download draws it: background, card,
 * slogan block, domain. No server imports — Satori (services/memoryImage.tsx)
 * and the browser preview (components/PdfPagePreview.tsx) render this one tree,
 * so the preview can't drift from the file. Only its text block is a second
 * drawing of renderer.tsx's `FooterText` (keep the two in step).
 */

/** Pixels per PDF point: 3 → 1728×2592 for the 8×12in page (216 DPI). */
export const MEMORY_IMAGE_SCALE = 3;
const S = MEMORY_IMAGE_SCALE;
export const MEMORY_IMAGE_WIDTH = V2_PAGE_WIDTH_PT * S;
export const MEMORY_IMAGE_HEIGHT = V2_PAGE_HEIGHT_PT * S;

export function MemoryPage({
  design,
  backgroundSrc,
  card,
  slogan,
  date,
  domain,
  layout,
  fontPrefix = "",
}: {
  design: PdfBackground;
  backgroundSrc: string;
  /** The card, already placed at `layout.card` × MEMORY_IMAGE_SCALE. */
  card: ReactNode;
  slogan: SloganLayout;
  date: string | null;
  domain: string;
  layout: PdfDownloadLayout;
  fontPrefix?: string;
}) {
  const { palette } = design;
  return (
      <div style={{ position: "relative", display: "flex", width: MEMORY_IMAGE_WIDTH, height: MEMORY_IMAGE_HEIGHT, backgroundColor: palette.page }}>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori, not the DOM */}
      <img src={backgroundSrc} width={MEMORY_IMAGE_WIDTH} height={MEMORY_IMAGE_HEIGHT} style={{ position: "absolute", left: 0, top: 0, width: MEMORY_IMAGE_WIDTH, height: MEMORY_IMAGE_HEIGHT }} />
      {card}
      {layout.footer.placement === "inside" ? (
        <FooterText
          palette={palette}
          fontPrefix={fontPrefix}
          slogan={slogan}
          date={date}
          domain={domain}
          left={layout.footer.box.left}
          top={layout.footer.box.top}
          width={layout.footer.box.width}
        />
      ) : (
        <FooterText palette={palette} fontPrefix={fontPrefix} slogan={slogan} date={date} left={layout.footer.left} top={layout.footer.top} width={layout.footer.width} />
      )}
      {layout.footer.placement === "below" && (
        <div
          style={{
            position: "absolute",
            display: "flex",
            justifyContent: "center",
            left: 0,
            top: layout.footer.domainTop * S,
            width: MEMORY_IMAGE_WIDTH,
            fontSize: 6.5 * S,
            letterSpacing: 2.6 * S,
            color: palette.mist,
            opacity: 0.55,
            fontFamily: `${fontPrefix}${SHARE_FONT_FAMILY}`,
          }}
        >
          {domain}
        </div>
      )}
    </div>
  );
}

/** renderer.tsx's `FooterText`, in Satori. Values are PDF points × S. */
function FooterText({
  palette,
  slogan,
  date,
  domain,
  left,
  top,
  width,
  fontPrefix,
}: {
  palette: PdfBackgroundPalette;
  slogan: SloganLayout;
  date: string | null;
  domain?: string;
  left: number;
  top: number;
  width: number;
  fontPrefix: string;
}) {
  const rule = { width: 66 * S, height: 0.6 * S, backgroundColor: palette.mist, opacity: 0.35 };
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        left: left * S,
        top: top * S,
        width: width * S,
        fontFamily: `${fontPrefix}${SHARE_FONT_FAMILY}`,
      }}
    >
      <div style={{ display: "flex", width: 34 * S, height: 2 * S }}>
        <div style={{ width: 34 * S, height: 1.6 * S, backgroundColor: palette.ornament }} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 16 * S }}>
        {slogan.lines.map((line, index) => (
          <div
            key={index}
            style={{
              display: "flex",
              whiteSpace: "pre",
              fontWeight: 700,
              fontSize: slogan.fontSize * S,
              lineHeight: PDF_SLOGAN_LINE_HEIGHT,
              letterSpacing: PDF_SLOGAN_LETTER_SPACING_EM * slogan.fontSize * S,
              color: palette.ink,
            }}
          >
            {line.head && <span style={{ whiteSpace: "pre" }}>{line.tail ? `${line.head} ` : line.head}</span>}
            {line.tail && <span style={{ color: palette.accent }}>{line.tail}</span>}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: 150 * S, height: 6 * S, marginTop: 16 * S }}>
        <div style={rule} />
        <div style={{ width: 6 * S, height: 6 * S, borderRadius: 3 * S, backgroundColor: palette.ornament }} />
        <div style={rule} />
      </div>
      {date && <div style={{ display: "flex", marginTop: 14 * S, fontSize: 7.5 * S, letterSpacing: 2.2 * S, color: palette.footerText ?? palette.mist, opacity: palette.footerText ? 1 : 0.8 }}>{date}</div>}
      {domain && <div style={{ display: "flex", marginTop: 12 * S, fontSize: 6.5 * S, letterSpacing: 2.6 * S, color: palette.footerText ?? palette.mist, opacity: palette.footerText ? 1 : 0.7 }}>{domain}</div>}
    </div>
  );
}
