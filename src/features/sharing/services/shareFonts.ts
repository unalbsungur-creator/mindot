import { loadCardFontFiles } from "@/features/fonts/server/prepare";
import { readPublicAsset } from "./publicAsset";
import { SHARE_FONT_FILES } from "./shareFontFiles";

export { BRAND_FONT_FAMILY, HAND_FONT_FAMILY, MONO_FONT_FAMILY, SHARE_FONT_FAMILY } from "./shareFontFiles";

export type LoadedFont = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700; style: "normal" };

/**
 * Reuses the exact Noto Sans latin-ext files already downloaded and
 * glyph-verified for the PDF renderer (see features/memories/services/
 * fonts.ts) — copied into `public/fonts/share/` (never moved: the PDF
 * renderer keeps reading its own copies under `src/features/.../assets/
 * fonts/` via `node:fs`, unaffected) so this renderer can load them over
 * HTTP via `readPublicAsset` instead — see that module's doc comment for
 * why a `public/`-relative filesystem read doesn't work in the Cloudflare
 * Worker this app deploys to. `next/og`'s `ImageResponse` takes font bytes
 * directly (an ArrayBuffer), unlike react-pdf, so no data-URI conversion is
 * needed here.
 *
 * Fraunces (brand text) and Caveat (hand-styled note content) were added
 * for the Memory Print redesign — same verification discipline as the
 * original Noto Sans assets: downloaded as static (non-variable) WOFF
 * files — a plain variable-font TTF, tried first, fails to render at all
 * in this project's Satori build (throws on any weight/text) — and
 * confirmed via `fontkit` to have full glyph coverage for the same
 * Turkish/German/French/Spanish diacritics before being committed to
 * `assets/fonts/`.
 */
export async function loadShareFonts(cardFonts: readonly string[] = []): Promise<LoadedFont[]> {
  const [share, own] = await Promise.all([
    Promise.all(
      SHARE_FONT_FILES.map(async ({ name, file, weight }): Promise<LoadedFont> => ({ name, data: await readPublicAsset(file), weight, style: "normal" }))
    ),
    // Only the fonts of the cards being drawn (features/fonts); this also registers their layout numbers.
    loadCardFontFiles(cardFonts),
  ]);
  return [...share, ...own];
}
