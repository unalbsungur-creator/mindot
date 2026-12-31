import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { decodePng } from "@/lib/assets/png";
import { estimateMemoryCardSize } from "@/features/sharing/services/noteCardSatori";
import { renderPdfCardImage } from "@/features/memories/services/pdfCardImage";
import { getDictionary } from "@/i18n/translations";
import { Note } from "../components/Note";
import { estimateNoteFootprint } from "../lib/footprint";
import { encodeLineByLine } from "../lib/lineText";
import { templateDisplayName } from "../lib/templateDisplayName";
import { CARD_COLORS, CARD_FORMATS, DEFAULT_TEMPLATE_ID, mindotTemplateId } from "./mindotCards";
import { getActiveNoteTemplates, getNoteTemplate, noteTemplates } from "./templates";

const RETIRED = [
  "classic-yellow", "warm-cream", "torn-kraft", "folded-blue", "minimal-white", "vintage-cream", "pinned-index",
  "tape-white", "polaroid", "notebook", "mint-square", "blue-rect", "kraft-tag", "pink-square",
];

/** WCAG 2.x relative luminance and contrast. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

describe("retired designs", () => {
  it("are exactly the CSS-drawn standard cards, none of them offered", () => {
    assert.deepEqual(noteTemplates.filter((t) => t.retired).map((t) => t.id), RETIRED);
    const offered = new Set(getActiveNoteTemplates().map((t) => t.id));
    for (const id of RETIRED) {
      assert.ok(!offered.has(id), id);
      // Cards already written with it are still drawn with it.
      assert.equal(getNoteTemplate(id).id, id);
    }
  });
});

describe("MINDOT card", () => {
  it("comes in 12 colors and 2 formats, all offered, yellow square by default", () => {
    assert.equal(CARD_COLORS.length, 12);
    assert.equal(DEFAULT_TEMPLATE_ID, "mindot-yellow");
    for (const { key, background, ink } of CARD_COLORS) {
      for (const format of CARD_FORMATS) {
        const template = getNoteTemplate(mindotTemplateId(key, format));
        assert.deepEqual(template.mindot, { color: key, format });
        assert.deepEqual(template.surface, { background, ink });
        assert.ok(getActiveNoteTemplates().includes(template));
        assert.ok(existsSync(`public${template.image}`), template.image);
        assert.equal(template.imageHeight! / template.imageWidth!, format === "portrait" ? 1.25 : 1);
      }
    }
  });

  it("passes WCAG AA for every color", () => {
    for (const { key, background, ink } of CARD_COLORS) {
      assert.ok(contrast(background, ink) >= 4.5, `${key}: ${contrast(background, ink).toFixed(2)}`);
    }
  });

  it("has a name in every language", () => {
    for (const locale of ["tr", "en", "de", "fr", "es"] as const) {
      const dictionary = getDictionary(locale);
      for (const { key } of CARD_COLORS) assert.ok(dictionary.write.cardColorNames[key], `${locale}: ${key}`);
      assert.ok(templateDisplayName(getNoteTemplate("mindot-night-portrait"), dictionary).includes(dictionary.write.cardFormatPortrait));
    }
  });

  it("is 4:5 on the board and in images when portrait", () => {
    const text = "Bugün denize baktım.";
    assert.deepEqual(estimateNoteFootprint("mindot-mint", text, "modern"), { width: 176, height: 176 });
    assert.deepEqual(estimateNoteFootprint("mindot-mint-portrait", text, "modern"), { width: 176, height: 220 });
    assert.deepEqual(estimateMemoryCardSize("mindot-mint-portrait", text, 400, "modern"), { width: 400, height: 500 });
  });

  it("draws its color, ink, signature and line-by-line text in the DOM", () => {
    const content = encodeLineByLine(["Ne olursan ol", "yine gel."], [undefined, "right"]);
    for (const { key, background, ink } of CARD_COLORS) {
      for (const format of CARD_FORMATS) {
        const html = renderToStaticMarkup(
          <Note variant="static" note={{ id: "n", content, authorName: "Ayşe", templateId: mindotTemplateId(key, format), size: "md", rotation: 0, position: { top: "0%", left: "0%" } }} />
        );
        for (const part of [`background-color:${background}`, `color:${ink}`, ">MINDOT<", "Ne olursan ol", "Ayşe"]) assert.ok(html.includes(part), `${key} ${format}: ${part}`);
        assert.ok(html.includes(format === "portrait" ? "aspect-ratio:600 / 750" : "aspect-ratio:600 / 600"), `${key} ${format}`);
      }
    }
  });

  it("rasterizes every color and format for the image and PDF downloads", async () => {
    for (const { key, background } of CARD_COLORS) {
      for (const format of CARD_FORMATS) {
        const card = await renderPdfCardImage({ content: "Bugün denize baktım.", templateId: mindotTemplateId(key, format), fontFamily: "modern", authorName: "Ayşe" }, []);
        const png = decodePng(card.png);
        const image = { ...png.header, data: png.rgba };
        // A point inside the paper, clear of text, signature and rounded corners.
        const x = Math.round(image.width / 2);
        const y = Math.round(image.height * 0.09);
        const pixel = [...image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];
        const expected = [1, 3, 5].map((at) => parseInt(background.slice(at, at + 2), 16));
        assert.ok(pixel.every((value, i) => Math.abs(value - expected[i]) <= 16), `${key} ${format}: ${pixel} ≠ ${expected}`);
      }
    }
  });
});
