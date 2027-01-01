/**
 * The four Atatürk cards' artwork: `node scripts/generate-ataturk-cards.mjs`.
 *
 * Each file is a whole 4:5 card face — the flat colour, its paper grain and the
 * portrait as a faint watermark — so every surface that draws a flat card draws
 * these with no code of their own. The masters (`assets/portraits/ataturk/`,
 * public domain, see docs/credits/ataturk-portraits.md) are only resized,
 * turned into one tone, faded and feathered: nothing is redrawn or retouched.
 * Seeded, so a rerun writes the same pixels.
 */
import { mkdirSync, statSync } from "node:fs";
import sharp from "sharp";

const WIDTH = 1080;
const HEIGHT = 1350;
const MAX_BYTES = 300 * 1024;
/**
 * `opacity` is the watermark's strength at its darkest (lightest, on navy)
 * point. `crop` is the part of the master used — `x` centred on the sitter,
 * from `y` down — `width` how wide it is drawn on the card, and `top` where it
 * starts, both as fractions of the card. It is centred, and what reaches past
 * the bottom edge is cut there: below the shoulders, behind the mark. `keep`
 * lists soft ellipses (centre and radii, in fractions of the master) over the
 * head and the body of a photograph with a backdrop, which fades away outside
 * them, so no rectangle shows; `gamma` lifts the shadows of a dark one. `tone` is the colour a black
 * (on navy: a white) point of the photograph moves the paper towards.
 */
const CARDS = [
  { key: "cream", master: "kocatepe-1922", background: "#F4EBDD", tone: "#3B2208", grain: 5, mottle: 2, opacity: 0.25, gamma: 1.2, keep: [[0.68, 0.17, 0.27, 0.17], [0.5, 0.45, 0.36, 0.34]], crop: { x: [0.17, 0.89], y: 0.04 }, width: 0.62, top: 0.485 },
  { key: "white", master: "kalpak-1923", background: "#FFFDF8", tone: "#101010", grain: 2, mottle: 0, opacity: 0.25, crop: { x: [0, 0.93], y: 0 }, width: 0.65, top: 0.49 },
  { key: "parchment", master: "papyon", background: "#EADCBD", tone: "#3A2106", grain: 5, mottle: 4, opacity: 0.25, gamma: 1.4, keep: [[0.5, 0.3, 0.32, 0.31], [0.52, 0.86, 0.6, 0.42]], crop: { x: [0.05, 1], y: 0 }, width: 0.63, top: 0.485 },
  { key: "night", master: "profil-1925", background: "#14233A", tone: "#F4EDE0", light: true, grain: 3, mottle: 0, opacity: 0.28, gamma: 0.55, keep: [[0.52, 0.37, 0.28, 0.26], [0.52, 0.87, 0.58, 0.42]], crop: { x: [0.04, 1], y: 0.12 }, width: 0.66, top: 0.485 },
];

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

function noise(seed) {
  let state = seed;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

/** Soft blotches for an old-paper look: a coarse random grid, smoothly interpolated. */
function mottling(random) {
  const cell = 90;
  const columns = Math.ceil(WIDTH / cell) + 2;
  const grid = Float32Array.from({ length: columns * (Math.ceil(HEIGHT / cell) + 2) }, () => random() * 2 - 1);
  return (x, y) => {
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    const fx = smooth(x / cell - gx);
    const fy = smooth(y / cell - gy);
    const at = (i, j) => grid[j * columns + i];
    return (at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx) * (1 - fy) + (at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx) * fy;
  };
}

mkdirSync("public/images/cards/ataturk", { recursive: true });
for (const [index, card] of CARDS.entries()) {
  const source = `assets/portraits/ataturk/${card.master}.jpg`;
  const meta = await sharp(source).metadata();
  const [from, to] = card.crop.x;
  const region = { left: Math.round(from * meta.width), top: Math.round(card.crop.y * meta.height) };
  region.width = Math.round((to - from) * meta.width);
  region.height = meta.height - region.top;
  const width = Math.round(card.width * WIDTH);
  const height = Math.round((width * region.height) / region.width);
  const left = Math.round((WIDTH - width) / 2);
  const top = Math.round(card.top * HEIGHT);
  const visible = Math.min(height, HEIGHT - top);
  // Normalised after the crop, so the tones are those of what is shown.
  const cropped = await sharp(source).extract(region).resize(width, height).toBuffer();
  const gray = await sharp(cropped).grayscale().normalise().raw().toBuffer({ resolveWithObject: true });
  const channels = gray.info.channels;

  const background = rgb(card.background);
  const tone = rgb(card.tone);
  const random = noise(20270101 + index);
  const blotch = mottling(noise(1881 + index));
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const shift = (random() - 0.5) * card.grain + blotch(x, y) * card.mottle;
      const px = x - left;
      const py = y - top;
      let amount = 0;
      if (px >= 0 && py >= 0 && px < width && py < visible) {
        const value = (gray.data[(py * width + px) * channels] / 255) ** (card.gamma ?? 1);
        // Soft at the top, where the signature can reach, and gone by the bottom edge behind the mark.
        let mask = smooth((1 - Math.abs(px / width - 0.5) * 2) / 0.3);
        if (card.keep) {
          const u = (region.left + (px / width) * region.width) / meta.width;
          const v = (region.top + (py / height) * region.height) / meta.height;
          mask = Math.max(...card.keep.map(([cx, cy, rx, ry]) => smooth((1.25 - Math.hypot((u - cx) / rx, (v - cy) / ry)) / 0.45))) * smooth((1 - Math.abs(px / width - 0.5) * 2) / 0.16);
        }
        const feather = mask * smooth(py / (visible * 0.28)) * smooth((visible - py) / (visible * 0.22));
        amount = card.opacity * feather * (card.light ? value : 1 - value);
      }
      for (let c = 0; c < 3; c++) {
        const paper = background[c] + shift;
        pixels[(y * WIDTH + x) * 3 + c] = Math.round(Math.min(255, Math.max(0, paper + (tone[c] - paper) * amount)));
      }
    }
  }
  const file = `public/images/cards/ataturk/${card.key}.jpg`;
  await sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).jpeg({ quality: 86, chromaSubsampling: "4:4:4" }).toFile(file);
  const { size } = statSync(file);
  if (size > MAX_BYTES) throw new Error(`${file}: ${size} bytes`);
  console.log(`${file} ${WIDTH}x${HEIGHT} ${(size / 1024).toFixed(0)} KB`);
}
