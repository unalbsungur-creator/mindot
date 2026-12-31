/** The share fonts' names and files, with no server imports: shareFonts.ts and the browser preview read the same list. */
export const SHARE_FONT_FAMILY = "Noto Sans";
/** The Memory Print's brand/heading font — matches the live site's `--font-display` (Fraunces), not a generic substitute. See noteCardSatori.tsx for why the note's own `font-hand`/`font-sans` choice is kept separate from this. */
export const BRAND_FONT_FAMILY = "Fraunces";
/** Note.tsx's `font-hand` (Tailwind `--font-hand` -> Google's Caveat, see globals.css) — used only for a note whose template has `font: "hand"`, exactly as Note.tsx renders it. */
export const HAND_FONT_FAMILY = "Caveat";
/** EPIC — Kart Yazı Tipi Seçenekleri: the "Daktilo" note-text choice — Geist Sans's own official monospace companion (Tailwind `--font-mono`, see globals.css), matching this project's existing Vercel-flavored design system rather than introducing an unrelated monospace family. */
export const MONO_FONT_FAMILY = "Geist Mono";

const FONT_DIR = "/fonts/share";

export const SHARE_FONT_FILES: readonly { name: string; file: string; weight: 400 | 600 | 700 }[] = [
  { name: SHARE_FONT_FAMILY, file: `${FONT_DIR}/NotoSans-Regular.woff`, weight: 400 },
  { name: SHARE_FONT_FAMILY, file: `${FONT_DIR}/NotoSans-Bold.woff`, weight: 700 },
  { name: BRAND_FONT_FAMILY, file: `${FONT_DIR}/Fraunces-Regular.woff`, weight: 400 },
  { name: BRAND_FONT_FAMILY, file: `${FONT_DIR}/Fraunces-SemiBold.woff`, weight: 600 },
  { name: HAND_FONT_FAMILY, file: `${FONT_DIR}/Caveat-Regular.woff`, weight: 400 },
  { name: HAND_FONT_FAMILY, file: `${FONT_DIR}/Caveat-Bold.woff`, weight: 700 },
  { name: MONO_FONT_FAMILY, file: `${FONT_DIR}/GeistMono-Regular.woff`, weight: 400 },
  { name: MONO_FONT_FAMILY, file: `${FONT_DIR}/GeistMono-Bold.woff`, weight: 700 },
];
