import { ImageResponse } from "next/og";
import { matchBrowserLocale } from "@/i18n/config";
import { PRODUCTION_SITE_URL } from "@/lib/siteConfig";
import { CARD_DATE_TIME_ZONE } from "@/features/notes/lib/cardDate";
import { getShareFormat } from "@/features/sharing/config/shareFormats";
import { sloganForLanguage } from "@/features/sharing/lib/shareCardData";
import { cachedImageRender } from "@/features/sharing/services/renderCache";
import { renderShareCard, type ShareCardNote } from "@/features/sharing/services/shareCardRenderer";
import { loadShareFonts } from "@/features/sharing/services/shareFonts";
import { getPdfBackground, pdfDesignFor, type PdfBackground } from "../config/pdfBackgrounds";
import { isPortraitCard } from "../lib/pdfCardBlock";
import { formatPdfDownloadDate } from "../lib/pdfDownloadDate";
import { layoutPdfDownload } from "../lib/pdfDownloadLayout";
import { MemoryPage, MEMORY_IMAGE_HEIGHT, MEMORY_IMAGE_SCALE, MEMORY_IMAGE_WIDTH } from "../lib/pdfPage";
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

export { MEMORY_IMAGE_HEIGHT, MEMORY_IMAGE_SCALE, MEMORY_IMAGE_WIDTH };
const S = MEMORY_IMAGE_SCALE;
/** The framed PDF's page is 9.6×12in (4:5) at the same pixels per point. */
export const FRAMED_IMAGE_SIZE = { width: 1728, height: 2160 };

export async function renderUnframedMemoryImage(
  primary: ShareCardNote,
  surrounding: ShareCardNote[],
  language: string,
  design: PdfBackground = getPdfBackground()
): Promise<Response> {
  const artwork = pdfDesignFor(design, isPortraitCard(primary.templateId));
  const [background, base] = await Promise.all([loadPdfBackground(artwork), buildPdfCardBlock(primary, surrounding), ensurePdfMeasureFontsLoaded()]);
  const slogan = layoutPdfSlogan(design, sloganForLanguage(language));
  const date = primary.createdAt ? formatPdfDownloadDate(new Date(primary.createdAt), matchBrowserLocale(language), CARD_DATE_TIME_ZONE) : null;
  const domain = new URL(PRODUCTION_SITE_URL).host.toUpperCase();
  const layout = layoutPdfDownload(design, base, { sloganLines: slogan.lines.length, hasDate: Boolean(date) });
  // The card rasterized as the PDF does it (so shadows end at the same edge), but at the size it takes here.
  const [card, fonts] = await Promise.all([renderPdfCardImage(primary, surrounding, (layout.card.width * S) / base.width), loadShareFonts([primary.fontFamily])]);
  const mime = artwork.assetFormat === "png" ? "image/png" : "image/jpeg";

  return new ImageResponse(
    (
      <MemoryPage
        design={design}
        backgroundSrc={`data:${mime};base64,${background.toString("base64")}`}
        card={
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori, not the DOM
          <img
            src={`data:image/png;base64,${card.png.toString("base64")}`}
            width={layout.card.width * S}
            height={layout.card.height * S}
            style={{ position: "absolute", left: layout.card.left * S, top: layout.card.top * S }}
          />
        }
        slogan={slogan}
        date={date}
        domain={domain}
        layout={layout}
      />
    ),
    { width: MEMORY_IMAGE_WIDTH, height: MEMORY_IMAGE_HEIGHT, fonts }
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
