import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import jpeg from "jpeg-js";
import { ATATURK_CARDS, ataturkCards, formTextAlign, isAtaturkCard, isAtaturkMessage } from "./ataturkCards";
import { getActiveNoteTemplates, getNoteTemplate } from "./templates";

const luminance = (r: number, g: number, b: number) => {
  const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
};

test("four portrait cards are offered and registered", () => {
  assert.equal(ataturkCards.length, 4);
  for (const card of ataturkCards) {
    assert.equal(getNoteTemplate(card.id), card);
    assert.ok(getActiveNoteTemplates().includes(card));
    assert.equal(card.imageWidth! / card.imageHeight!, 4 / 5);
  }
});

test("text keeps AA contrast against every pixel of the artwork, and files stay small", () => {
  for (const { key, ink } of ATATURK_CARDS) {
    const bytes = readFileSync(`public/images/cards/ataturk/${key}.jpg`);
    assert.ok(bytes.length <= 300 * 1024, `${key}: ${bytes.length}`);
    const { data, width, height } = jpeg.decode(bytes, { useTArray: true });
    assert.equal(width * 5, height * 4);
    const inkLuminance = luminance(parseInt(ink.slice(1, 3), 16), parseInt(ink.slice(3, 5), 16), parseInt(ink.slice(5, 7), 16));
    let worst = Infinity;
    for (let at = 0; at < data.length; at += 4) {
      const paper = luminance(data[at], data[at + 1], data[at + 2]);
      worst = Math.min(worst, (Math.max(paper, inkLuminance) + 0.05) / (Math.min(paper, inkLuminance) + 0.05));
    }
    assert.ok(worst >= 4.5, `${key}: ${worst.toFixed(2)}`);
  }
});

test("an Atatürk design starts centred; a choice and other cards are left alone", () => {
  assert.equal(formTextAlign("auto", "ataturk-cream"), "center");
  assert.equal(formTextAlign("left", "ataturk-cream"), "left");
  assert.equal(formTextAlign("right", "ataturk-night"), "right");
  assert.equal(formTextAlign("auto", "mindot-yellow"), "auto");
});

test("the label follows the card's design and a proposed one", () => {
  assert.ok(isAtaturkCard("ataturk-night"));
  assert.ok(!isAtaturkCard("mindot-night-portrait"));
  assert.ok(isAtaturkMessage({ templateId: "mindot-yellow", pendingTemplateId: "ataturk-white" }));
  assert.ok(!isAtaturkMessage({ templateId: "mindot-yellow", pendingTemplateId: null }));
});

test("every portrait in use is listed in the credits file", () => {
  const credits = readFileSync("docs/credits/ataturk-portraits.md", "utf8");
  for (const { source } of ATATURK_CARDS) assert.ok(credits.includes(source.page), source.file);
});
