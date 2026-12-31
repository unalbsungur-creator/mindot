import { encodeLineByLine, MAX_CARD_LINES, mergeOverflowLines, stripLineAlignMarks, toLineAlign } from "@/features/notes/lib/lineText";

/**
 * The stored form of a thought's text, applied by the server to both a new
 * message (`submitMessageForAuthor`) and a published note's revision
 * (`submitMessageRevisionForAuthor`) before any emptiness or length check:
 *
 * - line breaks become `\n` (`\r\n`, a lone `\r`, and U+2028/U+2029 too),
 * - a line holding only spaces/tabs counts as blank, and leading and
 *   trailing spaces/tabs on every line are dropped,
 * - two or more blank lines in a row collapse to one (at most `\n\n`),
 * - past `MAX_CARD_LINES` lines, blank lines go first and whatever still
 *   runs over joins the last line,
 * - leading and trailing whitespace of the whole text is trimmed.
 *
 * The writer's own line breaks are kept — every renderer shows them
 * (`whitespace-pre-line` in Note.tsx, `whiteSpace: "pre-line"` in the share
 * card, paragraphs in the PDF's `wrapTextToLines`). Normalizing only ever
 * shortens the text, so it never pushes a message over its card's limit.
 */
export function normalizeMessageContent(raw: string): string {
  const text = stripLineAlignMarks(raw)
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const lines = text.split("\n");
  return lines.length <= MAX_CARD_LINES ? text : mergeOverflowLines(lines.filter(Boolean)).join("\n");
}

/**
 * `normalizeMessageContent`, or — for a card written line by line — its lines
 * in their stored form (notes/lib/lineText.ts): blank ones skipped, at most
 * six, separated by the line-by-line marker. `lineAligns` (client-sent,
 * parallel to the lines of `raw`) gives a line its own alignment.
 */
export function normalizeCardContent(raw: string, lineByLine: boolean, lineAligns?: unknown): string {
  const text = normalizeMessageContent(raw);
  if (!lineByLine) return text;
  const aligns = Array.isArray(lineAligns) ? lineAligns.slice(0, 200).map(toLineAlign) : [];
  return encodeLineByLine(raw.split(/\r\n?|\n|[\u2028\u2029]/), aligns);
}
