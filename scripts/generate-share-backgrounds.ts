/**
 * The fixed part of every share image (features/sharing/lib/shareDesign.ts):
 * navy page, soft light behind the panel, the two clusters of dots, the logo,
 * the panel's frame, the divider and the domain.
 *
 *   npx tsx scripts/generate-share-backgrounds.ts
 *
 * Writes public/images/share/bg-*.png, each twice: with the logo as it is, and
 * (`-intl`) with its Turkish tagline row cut off, for the renderer to type the
 * note's language there. The logo is the designer's file
 * (assets/brand/mindot-logo-wide.png), only scaled; its own navy rectangle is
 * made clear so it meets the page without a seam. The dots come
 * from a fixed seed, so every run draws the same ones.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import sharp from "sharp";
import { CARD_SHADOW, LOGO_FILE, shareBackgroundFile, shareBackgroundLayouts, type ShareLayout } from "../src/features/sharing/lib/shareDesign";

const NAVY = "#021428";
const GLOW = "#143460";
const ORANGE = "#F2761E";
const BLUE = "#3E7CC4";
const MUTED = "#AAB6C8";

const root = path.resolve(__dirname, "..");
const logoFile = path.join(root, "assets/brand/mindot-logo-wide.png");
const font = fontkit.create(readFileSync(path.join(root, "public/fonts/share/NotoSans-Regular.woff"))) as fontkit.Font;

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlaps = (cx: number, cy: number, r: number, box: Rect, margin: number) =>
  cx + r > box.x - margin && cx - r < box.x + box.width + margin && cy + r > box.y - margin && cy - r < box.y + box.height + margin;

/** The logo's drawn pixels inside its file (824×504): wordmark, dotted D and tagline. */
const LOGO_INK = { x: 100 / 824, y: 80 / 504, width: 615 / 824, height: 340 / 504 };

/**
 * A quarter arc of dots around a corner: dense along the arc's middle,
 * thinning out on both sides. `orangeFirst` says which end of the arc is orange.
 */
function cluster(layout: ShareLayout, corner: "top-right" | "bottom-left", keepOut: Rect[], seed: number): string {
  const random = seeded(seed);
  const { radius, scale } = layout.dots;
  const cx = corner === "top-right" ? layout.width : 0;
  const cy = corner === "top-right" ? 0 : layout.height;
  const count = Math.round(radius * radius * 0.019);
  const dots: string[] = [];
  for (let i = 0; i < count; i++) {
    const turn = random(); // along the arc, 0..1
    const angle = (turn * Math.PI) / 2;
    // Two averaged randoms bunch the distance around the middle of the band.
    const spread = (random() + random()) / 2;
    const distance = radius * (0.15 + 1.05 * spread);
    const x = cx + (corner === "top-right" ? -1 : 1) * Math.cos(angle) * distance;
    const y = cy + (corner === "top-right" ? 1 : -1) * Math.sin(angle) * distance;
    const density = 1 - Math.min(1, Math.abs(spread - 0.55) * 2);
    const r = (2 + random() * random() * 7 * (0.45 + density)) * scale;
    const opacity = Math.min(1, 0.3 + density * 0.55 + random() * 0.25);
    // top-right: blue towards the top, orange towards the right edge; bottom-left the other way round.
    const blueChance = corner === "top-right" ? 1 - turn * 1.35 + 0.15 : 1 - turn * 1.1;
    const colour = random() < blueChance ? BLUE : ORANGE;
    if (keepOut.some((box) => overlaps(x, y, r, box, 10))) continue;
    dots.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${colour}" fill-opacity="${opacity.toFixed(2)}"/>`);
  }
  return dots.join("");
}

/** `text` as SVG paths, letter-spaced to exactly `width` and centred on (cx, cy). */
function spacedText(text: string, fontSize: number, width: number, cx: number, cy: number, colour: string): string {
  const run = font.layout(text);
  const unit = fontSize / font.unitsPerEm;
  const advance = run.positions.reduce((sum, position) => sum + position.xAdvance, 0) * unit;
  const spacing = (width - advance) / (run.glyphs.length - 1);
  const baseline = cy + (font.capHeight * unit) / 2;
  let x = cx - width / 2;
  return run.glyphs
    .map((glyph, i) => {
      const glyphPath = `<path transform="translate(${x.toFixed(2)} ${baseline.toFixed(2)}) scale(${unit} ${-unit})" d="${glyph.path.toSVG()}" fill="${colour}"/>`;
      x += run.positions[i].xAdvance * unit + spacing;
      return glyphPath;
    })
    .join("");
}

function pageSvg(layout: ShareLayout, logoHeight: number): string {
  const { width, height, panel, logo, divider, domain } = layout;
  const logoBox = { x: logo.x + LOGO_INK.x * logo.width, y: logo.y + LOGO_INK.y * logoHeight, width: LOGO_INK.width * logo.width, height: LOGO_INK.height * logoHeight };
  const keepOut: Rect[] = [panel, logoBox];
  const glowX = panel.x + panel.width / 2;
  const glowY = panel.y + panel.height * 0.47;
  const dotRadius = Math.max(4, divider.width * 0.015);
  const mid = divider.x + divider.width / 2;
  const gap = dotRadius * 3;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="${GLOW}" stop-opacity="0.72"/>
        <stop offset="0.55" stop-color="${GLOW}" stop-opacity="0.38"/>
        <stop offset="1" stop-color="${GLOW}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="${NAVY}"/>
    <ellipse cx="${glowX}" cy="${glowY}" rx="${panel.width * 0.72}" ry="${panel.height * 0.66}" fill="url(#glow)"/>
    ${cluster(layout, "top-right", keepOut, 20270101)}
    ${cluster(layout, "bottom-left", keepOut, 19231029)}
    <rect x="${panel.x}" y="${panel.y}" width="${panel.width}" height="${panel.height}" rx="34" fill="#ffffff" fill-opacity="0.04" stroke="${ORANGE}" stroke-width="3"/>
    <rect x="${panel.x + 16}" y="${panel.y + 16}" width="${panel.width - 32}" height="${panel.height - 32}" rx="22" fill="none" stroke="${ORANGE}" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="12 9"/>
    <path d="M${divider.x} ${divider.y}H${mid - gap}M${mid + gap} ${divider.y}H${divider.x + divider.width}" stroke="${ORANGE}" stroke-opacity="0.65" stroke-width="1.5"/>
    <circle cx="${mid}" cy="${divider.y}" r="${dotRadius}" fill="${ORANGE}" fill-opacity="0.85"/>
    ${spacedText("MIND-OT.COM", domain.fontSize, domain.textWidth, domain.x + domain.width / 2, domain.centerY, MUTED)}
  </svg>`;
}

/**
 * The logo at its drawn size, with only its own navy rectangle made clear:
 * a pixel's opacity follows how far it is from that navy (which varies a
 * little across the file), so the letters and dots keep their exact colours
 * and no rectangle shows on the page, even over the light behind the panel.
 */
const LOGO_NAVY = [4, 22, 43];
const NAVY_SPREAD = 10;
const SOFT_EDGE = 26;

async function keyedLogo(width: number, untagged: boolean): Promise<{ input: Buffer; height: number }> {
  const { data, info } = await sharp(logoFile).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const distance = Math.max(Math.abs(data[i] - LOGO_NAVY[0]), Math.abs(data[i + 1] - LOGO_NAVY[1]), Math.abs(data[i + 2] - LOGO_NAVY[2]));
    const alpha = Math.min(1, Math.max(0, (distance - NAVY_SPREAD) / SOFT_EDGE));
    const cut = untagged && Math.floor(i / 4 / info.width) >= LOGO_FILE.cutRow;
    data[i + 3] = cut ? 0 : Math.round(data[i + 3] * alpha);
  }
  const height = Math.round((width * info.height) / info.width);
  const input = await sharp(data, { raw: info }).resize(width, height, { kernel: "lanczos3" }).png().toBuffer();
  return { input, height };
}

async function writeCardShadow(): Promise<void> {
  const { card, margin, blur, opacity, file } = CARD_SHADOW;
  const size = card + margin * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect x="${margin}" y="${margin}" width="${card}" height="${card}" rx="8" fill="#000" fill-opacity="${opacity}"/></svg>`;
  const info = await sharp(Buffer.from(svg)).blur(blur).png({ compressionLevel: 9 }).toFile(path.join(root, "public/images/share", `${file}.png`));
  console.log(`${file}.png ${info.width}×${info.height} ${Math.round(info.size / 1024)} KB`);
}

async function main() {
  await writeCardShadow();
  for (const layout of shareBackgroundLayouts()) {
    for (const untagged of [false, true]) {
      const logo = await keyedLogo(layout.logo.width, untagged);
      const name = shareBackgroundFile(layout, untagged);
      const info = await sharp(Buffer.from(pageSvg(layout, logo.height)))
        .composite([{ input: logo.input, left: layout.logo.x, top: layout.logo.y }])
        .removeAlpha()
        .png({ compressionLevel: 9 })
        .toFile(path.join(root, "public/images/share", `${name}.png`));
      console.log(`${name}.png ${info.width}×${info.height} ${Math.round(info.size / 1024)} KB`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
