import { ImageResponse } from "next/og";
import { matchBrowserLocale } from "@/i18n/config";
import { PRODUCTION_SITE_URL } from "@/lib/siteConfig";
import { CARD_DATE_TIME_ZONE } from "@/features/notes/lib/cardDate";
import { getShareFormat } from "@/features/sharing/config/shareFormats";
import { sloganForLanguage } from "@/features/sharing/lib/shareCardData";
import type { SloganLayout } from "@/features/sharing/lib/sloganLayout";
import { cachedImageRender } from "@/features/sharing/services/renderCache";
import { renderShareCard, type ShareCardNote } from "@/features/sharing/services/shareCardRenderer";
import { loadShareFonts, SHARE_FONT_FAMILY } from "@/features/sharing/services/shareFonts";
import { getPdfBackground, type PdfBackground, type PdfBackgroundPalette } from "../config/pdfBackgrounds";
import { formatPdfDownloadDate } from "../lib/pdfDownloadDate";
import { layoutPdfDownload, PDF_SLOGAN_LETTER_SPACING_EM, PDF_SLOGAN_LINE_HEIGHT, V2_PAGE_HEIGHT_PT, V2_PAGE_WIDTH_PT } from "../lib/pdfDownloadLayout";
import type { MemoryProject } from "../types";
import { pngToJpeg } from "./jpeg";
import { loadMemorySource } from "./memorySource";
import { loadPdfBackground } from "./pdfBackground";
import { buildPdfCardBlock, renderPdfCardImage } from "./pdfCardImage";
import { layoutPdfSlogan } from "./pdfSlogan";
import { ensurePdfMeasureFontsLoaded } from "./pdfTextMeasure";

/**
 * A memory's PDF page as a JPEG (drawn as a PNG, then re-encoded — jpeg.ts). An unframed project is PDF Download V2 drawn
 * by Satori from the very same parts — background asset, `layoutPdfDownload`
 * geometry, slogan layout, card block, date rule — only the text block is a
 * second drawing of renderer.tsx's `FooterText` (keep the two in step). A
 * framed project is the same share "print" composition its PDF embeds.
 */

/** Pixels per PDF point: 3 → 1728×2592 for the 8×12in page (216 DPI). */
export const MEMORY_IMAGE_SCALE = 3;
const S = MEMORY_IMAGE_SCALE;
export const MEMORY_IMAGE_WIDTH = V2_PAGE_WIDTH_PT * S;
export const MEMORY_IMAGE_HEIGHT = V2_PAGE_HEIGHT_PT * S;
/** The framed PDF's page is 9.6×12in (4:5) at the same pixels per point. */
export const FRAMED_IMAGE_SIZE = { width: 1728, height: 2160 };

export async function renderUnframedMemoryImage(
  primary: ShareCardNote,
  surrounding: ShareCardNote[],
  language: string,
  design: PdfBackground = getPdfBackground()
): Promise<Response> {
  const [background, base] = await Promise.all([loadPdfBackground(design), buildPdfCardBlock(primary, surrounding), ensurePdfMeasureFontsLoaded()]);
  const slogan = layoutPdfSlogan(design, sloganForLanguage(language));
  const date = primary.createdAt ? formatPdfDownloadDate(new Date(primary.createdAt), matchBrowserLocale(language), CARD_DATE_TIME_ZONE) : null;
  const domain = new URL(PRODUCTION_SITE_URL).host.toUpperCase();
  const layout = layoutPdfDownload(design, base, { sloganLines: slogan.lines.length, hasDate: Boolean(date) });
  // The card rasterized as the PDF does it (so shadows end at the same edge), but at the size it takes here.
  const [card, fonts] = await Promise.all([renderPdfCardImage(primary, surrounding, (layout.card.width * S) / base.width), loadShareFonts()]);
  const { palette } = design;
  const mime = design.assetFormat === "png" ? "image/png" : "image/jpeg";

  return new ImageResponse(
    (
      <div style={{ position: "relative", display: "flex", width: MEMORY_IMAGE_WIDTH, height: MEMORY_IMAGE_HEIGHT, backgroundColor: palette.page }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori, not the DOM */}
        <img src={`data:${mime};base64,${background.toString("base64")}`} width={MEMORY_IMAGE_WIDTH} height={MEMORY_IMAGE_HEIGHT} style={{ position: "absolute", left: 0, top: 0 }} />
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori, not the DOM */}
        <img
          src={`data:image/png;base64,${card.png.toString("base64")}`}
          width={layout.card.width * S}
          height={layout.card.height * S}
          style={{ position: "absolute", left: layout.card.left * S, top: layout.card.top * S }}
        />
        {layout.footer.placement === "inside" ? (
          <FooterText
            palette={palette}
            slogan={slogan}
            date={date}
            domain={domain}
            left={layout.footer.box.left}
            top={layout.footer.box.top}
            width={layout.footer.box.width}
          />
        ) : (
          <FooterText palette={palette} slogan={slogan} date={date} left={layout.footer.left} top={layout.footer.top} width={layout.footer.width} />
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
            }}
          >
            {domain}
          </div>
        )}
      </div>
    ),
    { width: MEMORY_IMAGE_WIDTH, height: MEMORY_IMAGE_HEIGHT, fonts }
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
}: {
  palette: PdfBackgroundPalette;
  slogan: SloganLayout;
  date: string | null;
  domain?: string;
  left: number;
  top: number;
  width: number;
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
        fontFamily: SHARE_FONT_FAMILY,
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

/**
 * The image of `project`, rendered once per distinct content + deploy and
 * reused from the edge cache (renderCache.ts) — the card, its date setting,
 * frame and design are all in the key, so a change is a new image. The
 * cache is internal; the route answers `private, no-store` and has already
 * authorized the caller before this runs.
 */
export async function generateMemoryImage(project: MemoryProject, options: { backgroundId?: string | null } = {}): Promise<ArrayBuffer> {
  const { primary, surrounding, frame, language } = await loadMemorySource(project);
  const design = frame ? null : getPdfBackground(options.backgroundId);
  const input = { type: "jpg", primary, surrounding, language, frame: frame?.id ?? null, design: design?.id ?? null };
  const draw = async () =>
    frame
      ? renderShareCard({
          primary,
          surrounding,
          format: { ...getShareFormat("print"), ...FRAMED_IMAGE_SIZE },
          frame,
          slogan: sloganForLanguage(language),
        })
      : renderUnframedMemoryImage(primary, surrounding, language, design!);
  const response = await cachedImageRender(null, "memory-image", input, async () => {
    const png = await (await draw()).arrayBuffer();
    return new Response(pngToJpeg(png), { headers: { "Content-Type": "image/jpeg" } });
  });
  // Buffered here so a render failure is an error response, never half a picture.
  return response.arrayBuffer();
}
