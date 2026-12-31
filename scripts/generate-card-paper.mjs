/**
 * The MINDOT card's paper grain: a transparent overlay of very faint dark and
 * light specks, drawn over the card's flat color on every surface. Seeded, so
 * a rerun writes the same bytes.
 *   node scripts/generate-card-paper.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

/** Speck size in pixels of the 600px-wide file. */
const CELL = 2;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function paper(width, height) {
  let seed = 20261231;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += CELL) {
    for (let x = 0; x < width; x += CELL) {
      const r = random();
      // Most specks are nothing; the rest are barely there.
      const [tone, alpha] = r < 0.16 ? [0, 9] : r < 0.22 ? [0, 16] : r < 0.38 ? [255, 14] : [0, 0];
      for (let dy = 0; dy < CELL && y + dy < height; dy++) {
        for (let dx = 0; dx < CELL && x + dx < width; dx++) {
          const at = (y + dy) * (1 + width * 4) + 1 + (x + dx) * 4;
          raw[at] = raw[at + 1] = raw[at + 2] = tone;
          raw[at + 3] = alpha;
        }
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync("public/images/cards", { recursive: true });
for (const [name, height] of [["square", 600], ["portrait", 750]]) {
  const png = paper(600, height);
  writeFileSync(`public/images/cards/paper-${name}.png`, png);
  console.log(`paper-${name}.png 600x${height} ${(png.length / 1024).toFixed(0)} KB`);
}
