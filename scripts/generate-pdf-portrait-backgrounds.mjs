/**
 * The portrait (4:5) card's backgrounds: every PDF design whose card frame has
 * to grow for it, with that frame stretched downwards —
 * `node scripts/generate-pdf-portrait-backgrounds.mjs`. Rerun after a design's
 * artwork changes (after the two other generate-pdf-* scripts).
 *
 * `extension` must equal the design's `portraitExtension` in
 * features/memories/config/pdfBackgrounds.ts (pdfBackgrounds.test.ts checks).
 * `frame` is the outer edge of the painted frame, in asset pixels. The frame
 * is cut into three: both ends are moved as they are, the straight middle is
 * stretched. Everything outside the frame's own outline stays where it was.
 */
import { statSync } from "node:fs";
import sharp from "sharp";

const WIDTH = 1024;
const HEIGHT = 1536;
const MAX_BYTES = 450 * 1024;
/** Rows at each end of the frame moved unstretched: its corners and their ornaments. */
const CAP = 120;

/** `glow`: how far past the frame's edge its light reaches, carried along with it. */
const PATTERN = { frame: [198, 374, 826, 1224], radius: 26, glow: 0, extension: 134 };
const patterns = ["ebru", "gece-gogu", "suluboya", "eski-mektup", "cini", "akdeniz"];

export const PORTRAIT_DESIGNS = {
  classic: { source: "mindot-pdf-background-v2-clean.png", frame: [203, 401, 821, 1063], radius: 23, glow: 16, extension: 134 },
  "ivory-gold": { source: "mindot-ivory-gold.png", frame: [197, 371, 828, 1225], radius: 30, glow: 3, extension: 134 },
  "noir-silver": { source: "mindot-noir-silver.png", frame: [213, 368, 811, 1182], radius: 36, glow: 3, extension: 123 },
  botanical: { source: "mindot-botanical.png", frame: [213, 404, 811, 1188], radius: 32, glow: 3, extension: 125 },
  "soft-gradient": { source: "mindot-soft-gradient.png", frame: [199, 367, 826, 1194], radius: 32, glow: 3, extension: 134 },
  ...Object.fromEntries(patterns.map((id) => [id, { ...PATTERN, source: `web/${id}.jpg` }])),
};

/** A strip made `rows` tall, row by row: a library resize also nudges the frame's side lines sideways. */
async function stretchRows(strip, rows) {
  const { data, info } = await sharp(strip).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const stride = info.width * 3;
  const out = Buffer.alloc(stride * rows);
  for (let y = 0; y < rows; y++) {
    const at = (y * (info.height - 1)) / (rows - 1);
    const above = Math.floor(at);
    const below = Math.min(info.height - 1, above + 1);
    for (let x = 0; x < stride; x++) out[y * stride + x] = Math.round(data[above * stride + x] + (data[below * stride + x] - data[above * stride + x]) * (at - above));
  }
  return sharp(out, { raw: { width: info.width, height: rows, channels: 3 } }).png().toBuffer();
}

async function build(id, { source, frame: [x0, y0, x1, y1], radius, glow, extension }) {
  const page = await sharp(`public/images/pdf/${source}`).resize(WIDTH, HEIGHT).removeAlpha().png().toBuffer();
  const left = x0 - glow;
  const width = x1 + glow - left;
  const slice = (top, height) => sharp(page).extract({ left, top, width, height }).png().toBuffer();
  const head = y0 + CAP - (y0 - glow);
  const middle = y1 - CAP - (y0 + CAP);
  const height = head + middle + extension + CAP + glow;
  const stretched = await sharp({ create: { width, height, channels: 3, background: "#000" } })
    .composite([
      { input: await slice(y0 - glow, head), left: 0, top: 0 },
      { input: await stretchRows(await slice(y0 + CAP, middle), middle + extension), left: 0, top: head },
      { input: await slice(y1 - CAP, CAP + glow), left: 0, top: head + middle + extension },
    ])
    .png()
    .toBuffer();

  // The taller frame's outline as an alpha mask, feathered by the glow.
  const spread = Math.floor(glow / 2);
  const mask = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${glow - spread}" y="${glow - spread}" width="${x1 - x0 + 2 * spread}" height="${y1 - y0 + extension + 2 * spread}" rx="${radius + spread}" fill="#fff"/></svg>`
    )
  )
    .blur(Math.max(0.5, spread / 2))
    .ensureAlpha()
    .extractChannel("alpha")
    .raw()
    .toBuffer();
  // Compositing leaves an alpha channel behind; the mask has to be the only one.
  const layer = await sharp(await sharp(stretched).removeAlpha().png().toBuffer()).joinChannel(mask, { raw: { width, height, channels: 1 } }).png().toBuffer();
  const composed = await sharp(page).composite([{ input: layer, left, top: y0 - glow }]).png().toBuffer();

  const file = `public/images/pdf/web/${id}-portrait.jpg`;
  let quality = 88;
  do {
    await sharp(composed).jpeg({ quality, chromaSubsampling: "4:4:4" }).toFile(file);
  } while (statSync(file).size > MAX_BYTES && (quality -= 2) >= 60);
  await sharp(composed).resize(240, 360).webp({ quality: 70 }).toFile(`public/images/pdf/thumbs/${id}-portrait.webp`);
  await sharp(composed).resize(720, 1080).webp({ quality: 82 }).toFile(`public/images/pdf/preview/${id}-portrait.webp`);
  console.log(id, "q", quality, "web", statSync(file).size);
}

if (process.argv[1]?.endsWith("generate-pdf-portrait-backgrounds.mjs")) {
  for (const [id, design] of Object.entries(PORTRAIT_DESIGNS)) await build(id, design);
}
