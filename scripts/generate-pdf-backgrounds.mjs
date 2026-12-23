/**
 * Builds the runtime backgrounds and picker thumbnails of the PDF designs whose
 * masters are plain patterns: `node scripts/generate-pdf-backgrounds.mjs`.
 *
 * The catalog's artwork carries the logo and the card frame itself
 * (config/pdfBackgrounds.ts), so they are composed here, once, onto each
 * untouched master (`public/images/pdf/mindot-<id>.jpg`) — nothing extra is
 * drawn or decoded when a PDF or image is rendered. Layers, bottom to top:
 * pattern, a soft radial-gradient halo behind the logo (busy patterns only),
 * the frame panel, the dotted D and the MINDOT wordmark (both cut out of the
 * round brand badge and recoloured).
 */
import { statSync } from "node:fs";
import sharp from "sharp";

const WIDTH = 1024;
const HEIGHT = 1536;
const ORANGE = "#F2761E";
/** The blue of the badge's own dots. */
const BLUE = "#506e96";
const MAX_BYTES = 450 * 1024;

const DESIGNS = {
  ebru: { gold: "#B8913A", panel: "#F6F0E4", ink: "#0E2E50", halo: { color: "#F6F0E4", peak: 1 } },
  "gece-gogu": { gold: "#C9A55A", panel: "#1C1240", ink: "#F4EDE0", blue: "#6f9be0" },
  suluboya: { gold: "#C99A8E", panel: "#FFFDF9", ink: "#5A3A42" },
  "eski-mektup": { gold: "#8B6A3E", panel: "#EBDDBE", ink: "#3A2A18" },
  cini: { gold: "#1F4E9C", panel: "#FBF8F1", ink: "#1F4E9C", halo: { color: "#FBF8F1", peak: 1 } },
  akdeniz: { gold: "#2B8FA3", panel: "#F7F4EC", ink: "#0E4A63", halo: { color: "#F7F4EC", peak: 0.7 } },
};

/** The logo block's centre (D top 70, wordmark bottom 310) — the halo is centred on it. */
const HALO = { cx: 512, cy: 190, rx: 390, ry: 250 };

const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">${body}</svg>`);

const halo = ({ color, peak }) =>
  svg(`<defs><radialGradient id="h">
    <stop offset="0" stop-color="${color}" stop-opacity="${peak}"/>
    <stop offset="0.55" stop-color="${color}" stop-opacity="${peak * 0.92}"/>
    <stop offset="1" stop-color="${color}" stop-opacity="0"/>
  </radialGradient></defs><ellipse cx="${HALO.cx}" cy="${HALO.cy}" rx="${HALO.rx}" ry="${HALO.ry}" fill="url(#h)"/>`);

/** Outer x 200–824, y 376–1222; the dashed line 14px inside it — the card window starts 4px inside that. */
const frame = ({ panel, gold }) =>
  svg(`<rect x="200" y="376" width="624" height="846" rx="24" fill="${panel}" stroke="${gold}" stroke-width="3"/>
    <rect x="214" y="390" width="596" height="818" rx="14" fill="none" stroke="${gold}" stroke-width="1.5" stroke-dasharray="7 6" opacity="0.8"/>`);

const hex = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));

const badge = await sharp("public/images/brand/mindot-circle.png").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
/** The badge's navy, which is keyed out. */
const NAVY = [1, 19, 43];

/**
 * A region of the badge as a transparent layer: each pixel's distance from the
 * navy becomes its alpha, and its hue picks the new colour (orange dots and the
 * wordmark's D, blue dots, white letters).
 */
async function cutOut(region, height, ink, blue = BLUE) {
  const out = Buffer.alloc(region.width * region.height * 4);
  for (let y = 0; y < region.height; y++) {
    for (let x = 0; x < region.width; x++) {
      const at = ((region.top + y) * badge.info.width + region.left + x) * 4;
      const [r, g, b] = badge.data.subarray(at, at + 3);
      let color;
      let alpha;
      if (r - b > 25) [color, alpha] = [ORANGE, (r - NAVY[0]) / (238 - NAVY[0])];
      else if (ink && g > 40 && b - r < 40) [color, alpha] = [ink, (g - NAVY[1]) / (245 - NAVY[1])];
      else [color, alpha] = [blue, (b - NAVY[2] - 8) / (150 - NAVY[2] - 8)];
      out.set([...hex(color), Math.round(Math.min(1, Math.max(0, alpha)) * 255)], (y * region.width + x) * 4);
    }
  }
  const layer = await sharp(out, { raw: { width: region.width, height: region.height, channels: 4 } }).resize({ height }).png().toBuffer({ resolveWithObject: true });
  return { input: layer.data, left: Math.round((WIDTH - layer.info.width) / 2), width: layer.info.width };
}

for (const [id, design] of Object.entries(DESIGNS)) {
  const mark = await cutOut({ left: 128, top: 70, width: 247, height: 286 }, 190, undefined, design.blue);
  const word = await cutOut({ left: 96, top: 374, width: 313, height: 41 }, 41, design.ink);
  const page = await sharp(`public/images/pdf/mindot-${id}.jpg`)
    .resize(WIDTH, HEIGHT)
    .composite([
      ...(design.halo ? [{ input: halo(design.halo) }] : []),
      { input: frame(design) },
      { input: mark.input, left: mark.left, top: 68 },
      { input: word.input, left: word.left, top: 270 },
    ])
    .png()
    .toBuffer();

  // Full chroma like the other derivatives; a busy pattern steps the quality down to fit.
  const file = `public/images/pdf/web/${id}.jpg`;
  let quality = 88;
  do {
    await sharp(page).jpeg({ quality, chromaSubsampling: "4:4:4" }).toFile(file);
  } while (statSync(file).size > MAX_BYTES && (quality -= 2) >= 60);
  await sharp(page).resize(240, 360).webp({ quality: 70 }).toFile(`public/images/pdf/thumbs/${id}.webp`);
  console.log(id, "q", quality, "web", statSync(file).size, "thumb", statSync(`public/images/pdf/thumbs/${id}.webp`).size);
}
