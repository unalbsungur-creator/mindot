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
/**
 * Old Letter's wax seal, which the taller frame would cover, moves clear of it
 * (down and right) on the portrait page only. `box` holds the seal on the page,
 * `paper` is how far up the unframed master the patch left in its place is taken
 * from — five of the paper's ruled lines, so they still run straight (and more than the seal is tall).
 */
PORTRAIT_DESIGNS["eski-mektup"].seal = { master: "mindot-eski-mektup.jpg", box: { left: 772, top: 1280, width: 188, height: 188 }, dx: 44, dy: 28, paper: 202 };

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

/** The page without the seal, and the seal on its own (transparent around it) for its new place. */
async function liftSeal(page, { master, box, paper }) {
  const { width, height } = box;
  const raw = async (input, region) => sharp(input).extract(region).removeAlpha().raw().toBuffer();
  const here = await raw(page, box);
  const above = await raw(await sharp(`public/images/pdf/${master}`).resize(WIDTH, HEIGHT).png().toBuffer(), { ...box, top: box.top - paper });
  // The wax is far redder than the parchment and its ink.
  const wax = Buffer.alloc(width * height);
  for (let i = 0; i < wax.length; i++) wax[i] = Math.round(255 * Math.min(1, Math.max(0, (here[i * 3] - here[i * 3 + 1] - 40) / 25)));
  /** The mask grown by `by` pixels, then softened. */
  const soft = async (by, blur) => {
    const grown = Buffer.alloc(wax.length);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let max = 0;
        for (let dy = -by; dy <= by; dy++)
          for (let dx = -by; dx <= by; dx++) {
            if (dx * dx + dy * dy > by * by) continue;
            max = Math.max(max, wax[Math.min(height - 1, Math.max(0, y + dy)) * width + Math.min(width - 1, Math.max(0, x + dx))]);
          }
        grown[y * width + x] = max;
      }
    return sharp(grown, { raw: { width, height, channels: 1 } }).blur(blur).extractChannel(0).raw().toBuffer();
  };
  const hole = await soft(9, 2.5);
  // The paper's tone differs between the two places (the page darkens towards
  // its edges): the difference at the hole's rim is spread smoothly across it.
  const inside = [];
  for (let i = 0; i < wax.length; i++) if (hole[i] > 4) inside.push(i);
  const tone = [0, 1, 2].map((c) => {
    const diff = Float32Array.from(wax, (_, i) => (hole[i] > 4 ? 0 : here[i * 3 + c] - above[i * 3 + c]));
    for (let pass = 0; pass < 3000; pass++) for (const i of inside) diff[i] = (diff[i - 1] + diff[i + 1] + diff[i - width] + diff[i + width]) / 4;
    return diff;
  });
  const patched = Buffer.from(here);
  for (let i = 0; i < wax.length; i++)
    for (let c = 0; c < 3; c++) patched[i * 3 + c] = Math.min(255, Math.max(0, Math.round(here[i * 3 + c] + (above[i * 3 + c] + tone[c][i] - here[i * 3 + c]) * (hole[i] / 255))));
  const png = (data, channels) => sharp(data, { raw: { width, height, channels } }).png().toBuffer();
  const seal = await sharp(await png(here, 3)).joinChannel(await soft(1, 0.7), { raw: { width, height, channels: 1 } }).png().toBuffer();
  return { page: await sharp(page).composite([{ input: await png(patched, 3), left: box.left, top: box.top }]).removeAlpha().png().toBuffer(), seal };
}

async function build(id, { source, frame: [x0, y0, x1, y1], radius, glow, extension, seal }) {
  const original = await sharp(`public/images/pdf/${source}`).resize(WIDTH, HEIGHT).removeAlpha().png().toBuffer();
  const lifted = seal && (await liftSeal(original, seal));
  const page = lifted ? lifted.page : original;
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
  const composed = await sharp(page)
    .composite([{ input: layer, left, top: y0 - glow }, ...(lifted ? [{ input: lifted.seal, left: seal.box.left + seal.dx, top: seal.box.top + seal.dy }] : [])])
    .png()
    .toBuffer();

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
