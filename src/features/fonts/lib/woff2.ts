/**
 * TrueType / OpenType → WOFF2, with every table stored untransformed (the
 * format allows it: transform version 3 for glyf/loca, 0 for the rest), so
 * only a Brotli compressor is needed — `node:zlib`, which Workers provide.
 * Server and scripts only.
 */
import { brotliCompressSync, constants } from "node:zlib";

const KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT",
  "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH",
  "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar",
  "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

function base128(value: number): number[] {
  const bytes = [value & 0x7f];
  for (let rest = Math.floor(value / 128); rest > 0; rest = Math.floor(rest / 128)) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
}

const pad4 = (length: number) => Math.ceil(length / 4) * 4;

export function sfntToWoff2(input: Uint8Array): Uint8Array {
  const font = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const flavor = font.readUInt32BE(0);
  const tables = Array.from({ length: font.readUInt16BE(4) }, (_, i) => {
    const at = 12 + i * 16;
    const offset = font.readUInt32BE(at + 8);
    const length = font.readUInt32BE(at + 12);
    if (offset + length > font.length) throw new Error("A font table runs past the end of the file.");
    return { tag: font.toString("latin1", at, at + 4), data: font.subarray(offset, offset + length) };
  })
    // A signature doesn't survive repackaging.
    .filter((table) => table.tag !== "DSIG");
  // loca has to follow glyf directly.
  const loca = tables.findIndex((table) => table.tag === "loca");
  if (loca >= 0) {
    const [moved] = tables.splice(loca, 1);
    tables.splice(tables.findIndex((table) => table.tag === "glyf") + 1, 0, moved);
  }

  const directory: number[] = [];
  for (const { tag, data } of tables) {
    const known = KNOWN_TAGS.indexOf(tag);
    const transform = tag === "glyf" || tag === "loca" ? 3 : 0;
    directory.push((transform << 6) | (known >= 0 ? known : 63));
    if (known < 0) directory.push(...Buffer.from(tag, "latin1"));
    directory.push(...base128(data.length));
  }

  const raw = Buffer.concat(tables.map((table) => table.data));
  const compressed = brotliCompressSync(raw, {
    params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length },
  });
  const length = pad4(48 + directory.length + compressed.length);
  const out = Buffer.alloc(length);
  out.write("wOF2", 0, "latin1");
  out.writeUInt32BE(flavor, 4);
  out.writeUInt32BE(length, 8);
  out.writeUInt16BE(tables.length, 12);
  out.writeUInt32BE(12 + tables.length * 16 + tables.reduce((sum, table) => sum + pad4(table.data.length), 0), 16);
  out.writeUInt32BE(compressed.length, 20);
  out.writeUInt16BE(1, 24);
  Buffer.from(directory).copy(out, 48);
  compressed.copy(out, 48 + directory.length);
  return new Uint8Array(out);
}
