/** Font files for the tests, built from a shipped one. */
import { readFileSync } from "node:fs";

export const LORA = new Uint8Array(readFileSync("public/fonts/cards/lora.ttf"));

const tableRecord = (font: Buffer, tag: string) => {
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    if (font.toString("latin1", at, at + 4) === tag) return at;
  }
  throw new Error(`no ${tag}`);
};

/** `source` with one table renamed — enough for a reader to believe it has an `fvar`. */
export function withTableTag(source: Uint8Array, from: string, to: string): Uint8Array {
  const font = Buffer.from(source);
  font.write(to, tableRecord(font, from), "latin1");
  return font;
}

/** `source` with a character map that covers only `characters` (so the others are "missing"). */
export function withCharacterMap(source: Uint8Array, characters: string, glyphOf: (codePoint: number) => number): Uint8Array {
  const codes = [...new Set([...characters].map((ch) => ch.codePointAt(0)!))].sort((a, b) => a - b);
  const segments = [...codes.map((cp) => ({ cp, delta: (glyphOf(cp) - cp) & 0xffff })), { cp: 0xffff, delta: 1 }];
  const subtable = Buffer.alloc(16 + segments.length * 8);
  subtable.writeUInt16BE(4, 0);
  subtable.writeUInt16BE(subtable.length, 2);
  subtable.writeUInt16BE(segments.length * 2, 6);
  // searchRange, entrySelector, rangeShift — a browser rejects a table where these are wrong.
  const selector = Math.floor(Math.log2(segments.length));
  subtable.writeUInt16BE(2 ** selector * 2, 8);
  subtable.writeUInt16BE(selector, 10);
  subtable.writeUInt16BE(segments.length * 2 - 2 ** selector * 2, 12);
  segments.forEach(({ cp, delta }, i) => {
    subtable.writeUInt16BE(cp, 14 + i * 2);
    subtable.writeUInt16BE(cp, 16 + segments.length * 2 + i * 2);
    subtable.writeUInt16BE(delta, 16 + segments.length * 4 + i * 2);
  });
  const header = Buffer.alloc(12);
  header.writeUInt16BE(1, 2);
  header.writeUInt16BE(3, 4);
  header.writeUInt16BE(1, 6);
  header.writeUInt32BE(12, 8);
  const cmap = Buffer.concat([header, subtable]);
  const padded = Buffer.concat([Buffer.from(source), Buffer.alloc((4 - (source.length % 4)) % 4)]);
  const record = tableRecord(padded, "cmap");
  padded.writeUInt32BE(padded.length, record + 8);
  padded.writeUInt32BE(cmap.length, record + 12);
  return Buffer.concat([padded, cmap]);
}
