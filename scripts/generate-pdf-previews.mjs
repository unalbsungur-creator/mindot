/**
 * The large preview's backgrounds: every PDF design at 720×1080 (screen size,
 * not print size) — `node scripts/generate-pdf-previews.mjs`. Rerun after a
 * design's runtime background changes.
 */
import { mkdirSync, statSync } from "node:fs";
import sharp from "sharp";

const IDS = ["neon", "ivory-gold", "noir-silver", "botanical", "soft-gradient", "ebru", "gece-gogu", "suluboya", "eski-mektup", "cini", "akdeniz"];
const sources = [["classic", "public/images/pdf/mindot-pdf-background-v2-clean.png"], ...IDS.map((id) => [id, `public/images/pdf/web/${id}.jpg`])];

mkdirSync("public/images/pdf/preview", { recursive: true });
for (const [id, source] of sources) {
  const target = `public/images/pdf/preview/${id}.webp`;
  await sharp(source).resize(720, 1080).webp({ quality: 82 }).toFile(target);
  console.log(target, `${Math.round(statSync(target).size / 1024)} KB`);
}
