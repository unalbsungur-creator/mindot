/**
 * Reads a font file: is it a font we can draw cards with, does it have every
 * Turkish letter, and the numbers a card is laid out with. Server and scripts
 * only (fontkit).
 */
import { create, type Font } from "fontkit";
import { NOTE_FONT_CHARSET } from "@/features/notes/lib/noteFontMetrics.generated";

export const TURKISH_LETTERS = "ğĞşŞıİçÇöÖüÜ";

export type FontFileKind = "ttf" | "otf" | "woff2";

/** What the first four bytes say the file is; `null` for anything else (a collection included). */
export function fontFileKind(bytes: Uint8Array): FontFileKind | null {
  const magic = Buffer.from(bytes.subarray(0, 4)).toString("latin1");
  if (magic === "\u0000\u0001\u0000\u0000" || magic === "true") return "ttf";
  if (magic === "OTTO") return "otf";
  return magic === "wOF2" ? "woff2" : null;
}

export type FontAnalysis =
  | { ok: false; error: "not-a-font" | "broken" | "variable" }
  | { ok: true; kind: FontFileKind; font: Font; missing: string[] };

/** The Turkish letters the file can't draw itself — absent from its character map, or mapped to an empty glyph. */
function missingTurkishLetters(font: Font): string[] {
  return [...TURKISH_LETTERS].filter((letter) => {
    const cp = letter.codePointAt(0)!;
    return !font.hasGlyphForCodePoint(cp) || font.glyphForCodePoint(cp).path.commands.length === 0;
  });
}

export function analyzeFont(bytes: Uint8Array): FontAnalysis {
  const kind = fontFileKind(bytes);
  if (!kind) return { ok: false, error: "not-a-font" };
  try {
    const font = create(Buffer.from(bytes)) as Font;
    const tables = (font as unknown as { directory: { tables: Record<string, unknown> } }).directory.tables;
    // Satori can't draw a variable font.
    if (tables.fvar) return { ok: false, error: "variable" };
    if (!font.unitsPerEm || !font.characterSet.length || !font.familyName) return { ok: false, error: "broken" };
    // Reading every letter's outline and width is what shows a truncated or corrupt file.
    for (const cp of font.characterSet) {
      // (Control characters point at empty placeholder records some tools can't read.)
      if (cp < 0x20 || cp > 0x17f) continue;
      const glyph = font.glyphForCodePoint(cp);
      void glyph.path.commands.length;
      if (!Number.isFinite(glyph.advanceWidth)) return { ok: false, error: "broken" };
    }
    return { ok: true, kind, font, missing: missingTurkishLetters(font) };
  } catch {
    return { ok: false, error: "broken" };
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The layout numbers of a face (types.ts). */
export function fontMetrics(font: Font): { advances: string; sizeFactor: number; lineHeight: number } {
  const advances = [...NOTE_FONT_CHARSET]
    .map((ch) => {
      const cp = ch.codePointAt(0)!;
      return font.hasGlyphForCodePoint(cp) ? Math.round((font.glyphForCodePoint(cp).advanceWidth / font.unitsPerEm) * 1000) : 0;
    })
    .join(",");
  // Noto Sans has an x-height of 0.536 em; a smaller one is set larger.
  const xHeight = font.xHeight ? font.xHeight / font.unitsPerEm : 0.5;
  const extent = (font.ascent - font.descent) / font.unitsPerEm;
  return {
    advances,
    sizeFactor: Math.round(clamp(0.53 / xHeight, 1, 1.3) * 100) / 100,
    lineHeight: extent <= 1.27 ? 1.3 : extent <= 1.45 ? 1.375 : 1.5,
  };
}

/** `text` drawn in the face as one SVG path — how a font list shows each name without loading each file. */
export function fontNamePath(font: Font, text: string): { d: string; viewBox: string } {
  const run = font.layout(text);
  const scale = 100 / font.unitsPerEm;
  let x = 0;
  let d = "";
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  run.glyphs.forEach((glyph, index) => {
    const position = run.positions[index];
    const path = glyph.path.scale(scale, -scale).translate((x + position.xOffset) * scale, -position.yOffset * scale);
    if (path.commands.length) {
      d += path.toSVG();
      const b = path.bbox;
      box.minX = Math.min(box.minX, b.minX);
      box.minY = Math.min(box.minY, b.minY);
      box.maxX = Math.max(box.maxX, b.maxX);
      box.maxY = Math.max(box.maxY, b.maxY);
    }
    x += position.xAdvance;
  });
  // Two decimals are far below a screen pixel at the size a name is shown.
  d = d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10));
  // The same vertical box for every name in a face, so the names sit on one line.
  const top = Math.min(box.minY, (-font.ascent * scale * 3) / 4);
  const bottom = Math.max(box.maxY, (-font.descent * scale * 3) / 4);
  const round = (n: number) => Math.round(n * 10) / 10;
  return { d, viewBox: `${round(box.minX)} ${round(top)} ${round(box.maxX - box.minX)} ${round(bottom - top)}` };
}
