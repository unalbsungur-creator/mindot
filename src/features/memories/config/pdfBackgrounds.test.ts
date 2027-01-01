import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { readImageSize } from "../lib/imageSize";
import { loadPdfBackground } from "../services/pdfBackground";
import { INSIDE_FOOTER_DATE_PT, INSIDE_FOOTER_HEIGHT_PT, insideFooterHeight, layoutPdfDownload, PDF_SLOGAN_EXTRA_LINE_PT, V2_PAGE_HEIGHT_PT, V2_PAGE_WIDTH_PT, type PdfRect } from "../lib/pdfDownloadLayout";
import {
  DEFAULT_PDF_BACKGROUND_ID,
  getPdfBackground,
  isPdfBackgroundId,
  parsePdfBackgroundParam,
  PDF_BACKGROUND_SIZE,
  pdfBackgrounds,
  pdfDesignFor,
} from "./pdfBackgrounds";

const publicFile = (pathname: string) => path.join(process.cwd(), "public", pathname);

/** The designer backgrounds beyond the default, by catalog id → name and untouched master file. */
const NEW_DESIGNS: Record<string, { name: string; master: string }> = {
  neon: { name: "MINDOT Neon", master: "/images/pdf/mindot-neon.png" },
  "ivory-gold": { name: "Ivory Gold", master: "/images/pdf/mindot-ivory-gold.png" },
  "noir-silver": { name: "Noir Silver", master: "/images/pdf/mindot-noir-silver.png" },
  botanical: { name: "Botanical", master: "/images/pdf/mindot-botanical.png" },
  "soft-gradient": { name: "Soft Gradient", master: "/images/pdf/mindot-soft-gradient.png" },
  ebru: { name: "Ebru Marbling", master: "/images/pdf/mindot-ebru.jpg" },
  "gece-gogu": { name: "Night Sky", master: "/images/pdf/mindot-gece-gogu.jpg" },
  suluboya: { name: "Watercolor Blossom", master: "/images/pdf/mindot-suluboya.jpg" },
  "eski-mektup": { name: "Old Letter", master: "/images/pdf/mindot-eski-mektup.jpg" },
  cini: { name: "Iznik Tile", master: "/images/pdf/mindot-cini.jpg" },
  akdeniz: { name: "Mediterranean", master: "/images/pdf/mindot-akdeniz.jpg" },
};

test("the catalog lists the default design plus the other designs, each id once", () => {
  const ids = pdfBackgrounds.map((background) => background.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(new Set(ids), new Set([DEFAULT_PDF_BACKGROUND_ID, ...Object.keys(NEW_DESIGNS)]));
  for (const [id, { name }] of Object.entries(NEW_DESIGNS)) assert.equal(getPdfBackground(id).name, name);
});

test("the default design is the original V2 artwork, so a download without a choice is unchanged", () => {
  const classic = getPdfBackground(DEFAULT_PDF_BACKGROUND_ID);
  assert.equal(classic.asset, "/images/pdf/mindot-pdf-background-v2-clean.png");
  assert.deepEqual(classic.cardWindow, { x: 219, y: 417, width: 586, height: 631 });
  assert.deepEqual(classic.footer, { placement: "below", frameBottom: 1062, gap: 30 });
  assert.equal(getPdfBackground(undefined).id, DEFAULT_PDF_BACKGROUND_ID);
  assert.equal(getPdfBackground("no-such-design").id, DEFAULT_PDF_BACKGROUND_ID);
});

test("the default design's page layout is exactly the pre-catalog V2 layout", () => {
  // Values the original renderer.tsx computed for a 720×720 card: window x 245 / y 443 px
  // inside a 534×579 px area at 0.5625 pt/px, slogan block 30pt under the frame (y 1062 px),
  // domain 46pt above the page foot.
  const layout = layoutPdfDownload(getPdfBackground(DEFAULT_PDF_BACKGROUND_ID), { width: 720, height: 720 });
  assert.deepEqual(layout.window, { left: 137.8125, top: 249.1875, width: 300.375, height: 325.6875 });
  assert.deepEqual(layout.card, { left: 137.8125, top: 261.84375, width: 300.375, height: 300.375 });
  assert.deepEqual(layout.footer, { placement: "below", left: 0, top: 627.375, width: 576, domainTop: 818 });
});

test("only catalog ids are accepted from a request", () => {
  for (const background of pdfBackgrounds) assert.equal(isPdfBackgroundId(background.id), true);
  for (const bad of ["", "Neon", "neon ", "__proto__", "constructor", "toString", "../neon", null, undefined, 1, {}]) {
    assert.equal(isPdfBackgroundId(bad), false, String(bad));
  }
});

test("every runtime asset exists at the measured size, in its declared format, and stays small", () => {
  for (const background of pdfBackgrounds) {
    const file = publicFile(background.asset);
    assert.ok(existsSync(file), background.asset);
    const size = readImageSize(readFileSync(file));
    assert.deepEqual(size, { format: background.assetFormat, ...PDF_BACKGROUND_SIZE }, background.asset);
    // The new designs ship a web derivative, never the multi-MB master.
    if (background.id !== DEFAULT_PDF_BACKGROUND_ID) assert.ok(statSync(file).size <= 500 * 1024, `${background.asset} is over 500 KB`);
  }
});

test("the designers' masters are kept, and only the derivatives are loaded", () => {
  for (const { master } of Object.values(NEW_DESIGNS)) {
    assert.ok(existsSync(publicFile(master)), master);
    assert.ok(!pdfBackgrounds.some((background) => background.asset === master), `${master} must not be the runtime asset`);
  }
});

test("every design has a small WebP thumbnail", () => {
  for (const background of pdfBackgrounds) {
    const bytes = readFileSync(publicFile(background.thumbnail));
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF", background.thumbnail);
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP", background.thumbnail);
    assert.ok(bytes.length <= 30 * 1024, `${background.thumbnail} is over 30 KB`);
  }
});

const within = (inner: PdfRect, outer: PdfRect, slack = 0.01) =>
  inner.left >= outer.left - slack &&
  inner.top >= outer.top - slack &&
  inner.left + inner.width <= outer.left + outer.width + slack &&
  inner.top + inner.height <= outer.top + outer.height + slack;

const page: PdfRect = { left: 0, top: 0, width: V2_PAGE_WIDTH_PT, height: V2_PAGE_HEIGHT_PT };

/** Card blocks pdfCardImage.tsx can produce: a lone card (720 wide, various heights) and a card with neighbour rows (936 wide). */
const CARD_SIZES = [
  { width: 720, height: 720 },
  { width: 720, height: 1100 },
  { width: 720, height: 400 },
  { width: 936, height: 1100 },
  { width: 936, height: 1480 },
];

test("each design's card window sits on the page, and the card never leaves it or the frame", () => {
  for (const background of pdfBackgrounds) {
    const { x, y, width, height } = background.cardWindow;
    assert.ok(x > 0 && y > 0 && x + width < PDF_BACKGROUND_SIZE.width && y + height < PDF_BACKGROUND_SIZE.height, background.id);
    for (const card of CARD_SIZES) {
      const layout = layoutPdfDownload(background, card);
      assert.ok(within(layout.window, page), `${background.id}: window off the page`);
      assert.ok(within(layout.card, layout.window), `${background.id} ${card.width}x${card.height}: card leaves the frame`);
      // Aspect ratio is kept and the card is never upscaled past 0.5pt/px.
      assert.ok(Math.abs(layout.card.width / layout.card.height - card.width / card.height) < 1e-9);
      assert.ok(layout.card.width <= card.width * 0.5 + 1e-9);
    }
  }
});

test("the slogan/date/domain block never overlaps the card or leaves the frame or page — slogan on one line or two", () => {
  for (const background of pdfBackgrounds) {
    for (const card of CARD_SIZES) {
      for (const sloganLines of [1, 2]) {
        const layout = layoutPdfDownload(background, card, { sloganLines });
        const cardBottom = layout.card.top + layout.card.height;
        const label = `${background.id} ${card.width}x${card.height}, ${sloganLines} slogan line(s)`;
        if (layout.footer.placement === "inside") {
          assert.equal(layout.footer.box.height, insideFooterHeight(sloganLines));
          assert.ok(layout.footer.box.top >= cardBottom, `${label}: text overlaps the card`);
          assert.ok(within(layout.footer.box, layout.window), `${label}: text leaves the frame`);
        } else {
          const frameBottomPt = (background.footer.placement === "below" ? background.footer.frameBottom : 0) * (V2_PAGE_WIDTH_PT / PDF_BACKGROUND_SIZE.width);
          assert.ok(layout.footer.top > frameBottomPt && layout.footer.top > cardBottom, `${label}: text starts inside the frame`);
          // The below block is ~84pt tall (rule 2 + 16 + slogan ~20 + 16 + 6 + 14 + date ~9), plus a second slogan line, and must clear the domain line.
          const blockHeight = 84 + (sloganLines - 1) * PDF_SLOGAN_EXTRA_LINE_PT;
          assert.ok(layout.footer.top + blockHeight < layout.footer.domainTop, `${label}: slogan block runs into the domain`);
          assert.ok(layout.footer.domainTop + 10 < V2_PAGE_HEIGHT_PT, `${label}: domain off the page`);
        }
      }
    }
  }
});

test("a one-line slogan keeps the inside text block at its original height", () => {
  assert.equal(insideFooterHeight(1), INSIDE_FOOTER_HEIGHT_PT);
  assert.equal(insideFooterHeight(2), INSIDE_FOOTER_HEIGHT_PT + PDF_SLOGAN_EXTRA_LINE_PT);
});

test("a design keeps the card readable — the window never shrinks a lone card below ~250pt wide", () => {
  for (const background of pdfBackgrounds) {
    const layout = layoutPdfDownload(background, { width: 720, height: 720 });
    assert.ok(layout.card.width >= 250, `${background.id}: card only ${layout.card.width.toFixed(0)}pt wide`);
  }
});

test("the twelve designs, in picker order, by id and picker name, each with its own artwork", () => {
  assert.deepEqual(
    pdfBackgrounds.map((background) => [background.id, background.name]),
    [
      ["classic", "MINDOT Classic"],
      ["neon", "MINDOT Neon"],
      ["ivory-gold", "Ivory Gold"],
      ["noir-silver", "Noir Silver"],
      ["botanical", "Botanical"],
      ["soft-gradient", "Soft Gradient"],
      ["ebru", "Ebru Marbling"],
      ["gece-gogu", "Night Sky"],
      ["suluboya", "Watercolor Blossom"],
      ["eski-mektup", "Old Letter"],
      ["cini", "Iznik Tile"],
      ["akdeniz", "Mediterranean"],
    ]
  );
  assert.equal(new Set(pdfBackgrounds.map((background) => background.asset)).size, 12);
  for (const background of pdfBackgrounds) assert.equal(getPdfBackground(background.id), background);
});

test("?background=: absent → default design, each catalog id → itself, anything else → rejected", () => {
  assert.deepEqual(parsePdfBackgroundParam(null), { ok: true, backgroundId: null });
  assert.equal(getPdfBackground(null).id, DEFAULT_PDF_BACKGROUND_ID);
  for (const background of pdfBackgrounds) {
    assert.deepEqual(parsePdfBackgroundParam(background.id), { ok: true, backgroundId: background.id });
  }
  for (const bad of ["", "Classic", "NEON", " neon", "neon ", "ivory_gold", "__proto__", "constructor", "../classic", "classic,neon", "%6Eeon"]) {
    assert.deepEqual(parsePdfBackgroundParam(bad), { ok: false }, JSON.stringify(bad));
  }
});

test("the download route rejects a bad ?background= with 400 before auth or any lookup, and renders only the parsed id", () => {
  // The route imports next-auth and the PDF renderer, which this runner can't load,
  // so this reads its source: the parse, its 400, and the order of the checks.
  const source = readFileSync(path.join(process.cwd(), "src/app/api/memories/[projectId]/download/route.ts"), "utf-8");
  const parse = source.indexOf('parsePdfBackgroundParam(searchParams.get("background"))');
  const reject = source.indexOf('{ error: "invalid-background" }, { status: 400 }');
  const authCall = source.indexOf("await auth()");
  const lookup = source.indexOf("memoryRepository.getById(");
  const access = source.indexOf("checkMemoryOutputAccess(");
  const render = source.indexOf("generateMemoryPdf(project, { backgroundId })");
  for (const [name, index] of Object.entries({ parse, reject, authCall, lookup, access, render })) assert.ok(index > 0, `${name} not found`);
  assert.ok(parse < reject && reject < authCall && authCall < lookup && lookup < access && access < render);
  assert.doesNotMatch(source, /searchParams\.get\("background"\)(?![)])/, "the raw query value is never used directly");
});

test("without a date the inside block gives its row back to the card, and every design stays in bounds", () => {
  assert.equal(insideFooterHeight(1, false), insideFooterHeight(1) - INSIDE_FOOTER_DATE_PT);
  for (const background of pdfBackgrounds) {
    const card = { width: 720, height: 960 };
    const dated = layoutPdfDownload(background, card);
    const undated = layoutPdfDownload(background, card, { hasDate: false });
    assert.ok(undated.card.height >= dated.card.height, background.id);
    assert.ok(within(undated.card, undated.window), background.id);
    if (undated.footer.placement === "inside") assert.ok(within(undated.footer.box, undated.window), background.id);
  }
});

test("every design has a screen-size preview background, far below print size", () => {
  for (const background of pdfBackgrounds) {
    const bytes = readFileSync(publicFile(background.preview));
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP", background.preview);
    assert.ok(bytes.length <= 160 * 1024, `${background.preview} is over 160 KB`);
  }
});

test("a portrait card's paper is as wide as a square image card's on every design, inside its stretched frame and page", () => {
  // The blocks pdfCardBlock makes: an image card fills its 720; the portrait MINDOT card adds 33 of shadow room a side.
  const square = { width: 720, height: 720 };
  const portrait = { width: 786, height: 966, squareHeight: 786, shadowRoom: 33 };
  for (const background of pdfBackgrounds) {
    for (const hasDate of [true, false]) {
      const a = layoutPdfDownload(background, square, { hasDate });
      const b = layoutPdfDownload(background, portrait, { hasDate });
      const label = `${background.id}, date ${hasDate}`;
      const scale = b.card.width / portrait.width;
      const paper = { left: b.card.left + 33 * scale, top: b.card.top + 33 * scale, width: 720 * scale, height: 900 * scale };
      assert.ok(Math.abs(a.card.width - paper.width) < 1e-9, `${label}: ${paper.width} vs ${a.card.width}`);
      assert.ok(Math.abs(a.card.left - paper.left) < 1e-9, `${label}: side gap differs`);
      assert.ok(within(paper, b.window), `${label}: card leaves the frame`);
      assert.ok(within(b.window, page), `${label}: frame off the page`);
      if (b.footer.placement === "inside") assert.ok(within(b.footer.box, b.window), `${label}: text leaves the frame`);
      else assert.ok(b.footer.top + 84 < b.footer.domainTop, `${label}: slogan block runs into the domain`);
    }
  }
});

test("a square MINDOT card's paper is as wide as a square image card's on every design", () => {
  const image = { width: 720, height: 720 };
  const mindot = { width: 786, height: 786, squareHeight: undefined, shadowRoom: 33 };
  for (const background of pdfBackgrounds) {
    for (const hasDate of [true, false]) {
      const a = layoutPdfDownload(background, image, { hasDate });
      const b = layoutPdfDownload(background, mindot, { hasDate });
      const scale = b.card.width / mindot.width;
      const label = `${background.id}, date ${hasDate}`;
      assert.ok(Math.abs(a.card.width - 720 * scale) < 1e-9, `${label}: width`);
      assert.ok(Math.abs(a.card.left - (b.card.left + 33 * scale)) < 1e-9, `${label}: side gap`);
      assert.ok(Math.abs(a.card.top - (b.card.top + 33 * scale)) < 1e-9, `${label}: top`);
      assert.deepEqual(b.footer, a.footer, `${label}: the text under it moved`);
    }
  }
});

test("each stretched artwork exists at the page size, stays small, and was made with the catalog's extension", async () => {
  const { PORTRAIT_DESIGNS } = await import(pathToFileURL(path.join(process.cwd(), "scripts/generate-pdf-portrait-backgrounds.mjs")).href);
  const extended = pdfBackgrounds.filter((background) => background.portraitExtension > 0);
  assert.deepEqual(new Set(Object.keys(PORTRAIT_DESIGNS)), new Set(extended.map((background) => background.id)));
  for (const background of pdfBackgrounds) {
    assert.equal(pdfDesignFor(background, false), background);
    if (!background.portraitExtension) {
      assert.equal(pdfDesignFor(background, true), background);
      continue;
    }
    assert.equal(PORTRAIT_DESIGNS[background.id].extension, background.portraitExtension, background.id);
    const artwork = pdfDesignFor(background, true);
    const bytes = readFileSync(publicFile(artwork.asset));
    assert.deepEqual(readImageSize(bytes), { format: "jpg", ...PDF_BACKGROUND_SIZE }, artwork.asset);
    assert.ok(bytes.length <= 500 * 1024, `${artwork.asset} is over 500 KB`);
    assert.ok(statSync(publicFile(artwork.thumbnail)).size <= 30 * 1024, artwork.thumbnail);
    assert.ok(statSync(publicFile(artwork.preview)).size <= 160 * 1024, artwork.preview);
  }
});

test("the square and the portrait artwork of one design never answer for each other from the loader's cache", async () => {
  for (const background of pdfBackgrounds.filter((design) => design.portraitExtension > 0)) {
    for (const portrait of [true, false, true]) {
      const design = pdfDesignFor(background, portrait);
      assert.ok((await loadPdfBackground(design)).equals(readFileSync(publicFile(design.asset))), design.asset);
    }
  }
});
