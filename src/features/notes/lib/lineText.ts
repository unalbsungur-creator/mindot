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
 * Draw a card through `layoutCardText`; show the text anywhere else through
 * `plainCardText`.
 */
export const LINE_SEPARATOR = "\u2028";
export const MAX_CARD_LINES = 6;

export function isLineByLine(content: string): boolean {
  return content.includes(LINE_SEPARATOR);
}

/** A line-by-line card's lines, without the single-line marker. */
export function cardLines(content: string): string[] {
  return (content.startsWith(LINE_SEPARATOR) ? content.slice(1) : content).split(LINE_SEPARATOR);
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

/** The stored form of a line-by-line card: trimmed lines, blank ones skipped; "" when nothing is left. */
export function encodeLineByLine(lines: string[]): string {
  const kept = mergeOverflowLines(lines.map((line) => line.trim()).filter(Boolean));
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
  /** Where the caret goes. */
  index: number;
  caret: number;
}

/** Enter in box `index`: the text after the caret moves on to the next box. */
export function breakLine(lines: string[], index: number, start: number, end: number): LineEdit {
  const after = lines[index].slice(end);
  if (index >= MAX_CARD_LINES - 1) return { lines, index, caret: start };
  const next = [...lines];
  if (after !== "") {
    const spare = next.findIndex((line, i) => i > index && line === "");
    next[index] = next[index].slice(0, start);
    if (spare === -1) next[index + 1] = `${after} ${next[index + 1]}`.trim();
    else {
      next.splice(spare, 1);
      next.splice(index + 1, 0, after);
    }
  }
  return { lines: next, index: index + 1, caret: 0 };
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
export function pasteLines(lines: string[], index: number, start: number, end: number, text: string, max: number): LineEdit {
  const pasted = text.split(/\r\n?|\n|[\u2028\u2029]/).map((line) => line.trim()).filter(Boolean);
  if (pasted.length === 0) return { lines, index, caret: start };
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
  return { lines: next, index: at, caret: Math.min(index + lastAt < MAX_CARD_LINES ? caret : next[at].length, next[at].length) };
}
