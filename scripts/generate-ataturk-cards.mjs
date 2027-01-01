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
/** The watermark's strength at its darkest (lightest, on navy) point. */
const OPACITY = 0.15;

/**
 * `oval` fades a photograph with a dark backdrop to an ellipse around the
 * sitter, so no rectangle shows; `gamma` lifts the shadows of a dark one.
 * `box` is where the portrait goes, in fractions of the card: it sits in the
 * lower part, beside the centre line, so the face stays below the text box
 * (which ends at 56%). `tone` is the colour a black (on navy: a white) point of
 * the photograph moves the paper towards.
 */
const CARDS = [
  { key: "cream", master: "kocatepe-1922", background: "#F4EBDD", tone: "#3B2208", grain: 5, mottle: 2, box: { left: 0.57, top: 0.56, height: 0.44 } },
  { key: "white", master: "kalpak-1923", background: "#FFFDF8", tone: "#101010", grain: 2, mottle: 0, box: { left: 0.57, top: 0.565, height: 0.435 } },
  { key: "parchment", master: "papyon", background: "#EADCBD", tone: "#3A2106", grain: 5, mottle: 4, oval: true, box: { left: 0.01, top: 0.575, height: 0.425 } },
  { key: "night", master: "profil-1925", background: "#14233A", tone: "#F4EDE0", light: true, oval: true, opacity: 0.3, gamma: 0.55, grain: 3, mottle: 0, box: { left: 0.02, top: 0.525, height: 0.475 } },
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
  const height = Math.round(card.box.height * HEIGHT);
  const width = Math.round((height * meta.width) / meta.height);
  const left = Math.round(card.box.left * WIDTH);
  const top = Math.round(card.box.top * HEIGHT);
  const gray = await sharp(source).resize(width, height).grayscale().normalise().raw().toBuffer({ resolveWithObject: true });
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
      if (px >= 0 && py >= 0 && px < width && py < height) {
        const value = (gray.data[(py * width + px) * channels] / 255) ** (card.gamma ?? 1);
        // Feathered edges: wide at the sides and top, short where the card itself ends.
        const feather = card.oval
          ? smooth((1 - Math.hypot((px / width - 0.5) / 0.52, (py / height - 0.5) / 0.54)) / 0.4) * smooth((height - py) / (height * 0.12))
          : smooth(px / (width * 0.22)) * smooth((width - px) / (width * 0.22)) * smooth(py / (height * 0.14)) * smooth((height - py) / (height * 0.16));
        amount = (card.opacity ?? OPACITY) * feather * (card.light ? value : 1 - value);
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
