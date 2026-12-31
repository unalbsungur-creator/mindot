/**
 * "Write line by line": the writer breaks the thought into at most
 * `MAX_CARD_LINES` lines and no surface breaks them again.
 *
 * The choice lives in the message text itself — no column, no migration:
 * the lines of such a card are separated by U+2028 (LINE SEPARATOR), where
 * every other card uses "\n". `normalizeCardContent` (messages/lib) turns
 * any U+2028 a writer types or pastes into "\n" unless the server itself is
 * storing a line-by-line card, so only this choice can produce it. A single
 * line carries one leading separator so it stays marked.
 *
 * A line with its own alignment starts with one invisible mark
 * (`LINE_ALIGN_MARKS`); a line without one follows the card's alignment. The
 * marks are part of the text for the same reason as the separator, and so
 * that a pending revision carries lines and alignments together.
 *
 * Draw a card through `layoutCardText`; show the text anywhere else through
 * `plainCardText`.
 */
export const LINE_SEPARATOR = "\u2028";
export const MAX_CARD_LINES = 6;

export type LineAlign = "left" | "center" | "right";

/** U+2062–U+2064, invisible operators: `normalizeMessageContent` removes any a writer types. */
export const LINE_ALIGN_MARKS: Record<LineAlign, string> = { left: "\u2062", center: "\u2063", right: "\u2064" };
const ANY_ALIGN_MARK = /[\u2062-\u2064]/g;

export function stripLineAlignMarks(text: string): string {
  return text.replace(ANY_ALIGN_MARK, "");
}

/** Any client-sent value as a line's alignment; unknown is "follows the card". */
export function toLineAlign(value: unknown): LineAlign | undefined {
  return value === "left" || value === "center" || value === "right" ? value : undefined;
}

export function isLineByLine(content: string): boolean {
  return content.includes(LINE_SEPARATOR);
}

function markedLines(content: string): string[] {
  return (content.startsWith(LINE_SEPARATOR) ? content.slice(1) : content).split(LINE_SEPARATOR);
}

/** A line-by-line card's lines, without the single-line marker and the alignment marks. */
export function cardLines(content: string): string[] {
  return markedLines(content).map(stripLineAlignMarks);
}

/** Each line's own alignment, parallel to `cardLines`; `undefined` follows the card. */
export function cardLineAligns(content: string): (LineAlign | undefined)[] {
  return markedLines(content).map((line) => (Object.keys(LINE_ALIGN_MARKS) as LineAlign[]).find((align) => line.startsWith(LINE_ALIGN_MARKS[align])));
}

/** The text with ordinary "\n" breaks — for metadata, excerpts, moderation and editing. */
export function plainCardText(content: string): string {
  return isLineByLine(content) ? cardLines(content).join("\n") : content;
}

/** What counts against a card's limit: a line-by-line card's separators don't. */
export function cardTextLength(content: string): number {
  return isLineByLine(content) ? cardLines(content).reduce((sum, line) => sum + [...line].length, 0) : [...content].length;
}

/** At most `MAX_CARD_LINES` lines: whatever runs past the last one joins it. */
export function mergeOverflowLines(lines: string[]): string[] {
  if (lines.length <= MAX_CARD_LINES) return lines;
  const last = lines.slice(MAX_CARD_LINES - 1).filter((line) => line.trim() !== "").join(" ");
  return [...lines.slice(0, MAX_CARD_LINES - 1), last];
}

/**
 * The stored form of a line-by-line card: trimmed lines, blank ones skipped;
 * "" when nothing is left. `aligns` is parallel to `lines`; lines joined past
 * the sixth keep the sixth's.
 */
export function encodeLineByLine(lines: string[], aligns: readonly (LineAlign | undefined)[] = []): string {
  const filled = lines.map((line, index) => ({ text: stripLineAlignMarks(line).trim(), align: aligns[index] })).filter((line) => line.text);
  const kept = mergeOverflowLines(filled.map((line) => line.text)).map((text, index) => {
    const align = filled[index].align;
    return align ? LINE_ALIGN_MARKS[align] + text : text;
  });
  if (kept.length === 0) return "";
  return kept.length === 1 ? LINE_SEPARATOR + kept[0] : kept.join(LINE_SEPARATOR);
}

// ---------------------------------------------------------------------------
// The six line boxes of the writing forms. Their value is one string joined by
// "\n" (empty boxes included), the same state the free textarea edits.
// ---------------------------------------------------------------------------

export function toLineBoxes(value: string): string[] {
  const lines = mergeOverflowLines(value.split("\n"));
  return [...lines, ...Array<string>(MAX_CARD_LINES - lines.length).fill("")];
}

/** The text as typed → line boxes, when the writer turns the choice on: blank lines go. */
export function toLineByLineDraft(text: string): string {
  return mergeOverflowLines(text.split("\n").map((line) => line.trim()).filter(Boolean)).join("\n");
}

/** Line boxes → one text, when the writer turns the choice off. */
export function toFreeDraft(value: string): string {
  return value.split("\n").filter((line) => line.trim() !== "").join("\n");
}

export interface LineEdit {
  lines: string[];
  /** Parallel to `lines`: an alignment travels with its text. */
  aligns: (LineAlign | undefined)[];
  /** Where the caret goes. */
  index: number;
  caret: number;
}

/** Enter in box `index`: the text after the caret moves on to the next box. */
export function breakLine(lines: string[], index: number, start: number, end: number, aligns: (LineAlign | undefined)[] = []): LineEdit {
  const after = lines[index].slice(end);
  if (index >= MAX_CARD_LINES - 1) return { lines, aligns, index, caret: start };
  const next = [...lines];
  const nextAligns = Array.from({ length: MAX_CARD_LINES }, (_, i) => aligns[i]);
  if (after !== "") {
    const spare = next.findIndex((line, i) => i > index && line === "");
    next[index] = next[index].slice(0, start);
    if (spare === -1) next[index + 1] = `${after} ${next[index + 1]}`.trim();
    else {
      next.splice(spare, 1);
      next.splice(index + 1, 0, after);
      nextAligns.splice(spare, 1);
      nextAligns.splice(index + 1, 0, aligns[index]);
    }
  }
  return { lines: next, aligns: nextAligns, index: index + 1, caret: 0 };
}

/** Keeps the boxes' total within `max` characters, cutting from the last box back. */
function cutToTotal(lines: string[], max: number): string[] {
  let over = lines.reduce((sum, line) => sum + [...line].length, 0) - max;
  const next = [...lines];
  for (let i = next.length - 1; i >= 0 && over > 0; i--) {
    const chars = [...next[i]];
    const cut = Math.min(over, chars.length);
    next[i] = chars.slice(0, chars.length - cut).join("");
    over -= cut;
  }
  return next;
}

/**
 * A multi-line paste into box `index`: its lines fill that box and the ones
 * after it (text already further down moves down), past the sixth they join
 * the last box, and the total stays within `max` — what a textarea's
 * `maxLength` does to a paste.
 */
export function pasteLines(lines: string[], index: number, start: number, end: number, text: string, max: number, aligns: (LineAlign | undefined)[] = []): LineEdit {
  const pasted = text.split(/\r\n?|\n|[\u2028\u2029]/).map((line) => stripLineAlignMarks(line).trim()).filter(Boolean);
  if (pasted.length === 0) return { lines, aligns, index, caret: start };
  const before = lines[index].slice(0, start);
  const after = lines[index].slice(end);
  const filled = [...pasted];
  filled[0] = before + filled[0];
  const lastAt = filled.length - 1;
  const caret = filled[lastAt].length;
  filled[lastAt] += after;
  const merged = mergeOverflowLines([...lines.slice(0, index), ...filled, ...lines.slice(index + 1).filter(Boolean)]);
  const next = cutToTotal([...merged, ...Array<string>(MAX_CARD_LINES - merged.length).fill("")], max);
  const at = Math.min(index + lastAt, MAX_CARD_LINES - 1);
  // Pasted lines take the alignment of the box they were pasted into.
  const nextAligns = [
    ...Array.from({ length: index }, (_, i) => aligns[i]),
    ...pasted.map(() => aligns[index]),
    ...lines.map((line, i) => ({ line, align: aligns[i] })).slice(index + 1).filter((entry) => entry.line).map((entry) => entry.align),
  ].slice(0, MAX_CARD_LINES);
  return { lines: next, aligns: nextAligns, index: at, caret: Math.min(index + lastAt < MAX_CARD_LINES ? caret : next[at].length, next[at].length) };
}
