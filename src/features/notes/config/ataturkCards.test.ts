import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import jpeg from "jpeg-js";
import { locales } from "@/i18n/config";
import { ATATURK_CARDS, ATATURK_PRINCIPLES, ATATURK_REFORMS, ataturkCards, ataturkLabelLocale, formTextAlign, isAtaturkCard, isAtaturkMessage, withAtaturkLocale } from "./ataturkCards";
import { getActiveNoteTemplates, getNoteTemplate } from "./templates";

const luminance = (r: number, g: number, b: number) => {
  const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
};

const contrast = (a: string, b: string) => {
  const [x, y] = [a, b].map((hex) => luminance(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

test("four portraits, and five reforms and six principles in every language, are offered and registered", () => {
  assert.equal(ataturkCards.length, 4 + (5 + 6) * locales.length);
  for (const card of ataturkCards) {
    assert.equal(getNoteTemplate(card.id), card);
    assert.ok(getActiveNoteTemplates().includes(card));
    assert.equal(card.imageWidth! / card.imageHeight!, 4 / 5);
  }
});

test("text keeps AA contrast against every pixel under it, and files stay small", () => {
  for (const card of ataturkCards) {
    const bytes = readFileSync(`public${card.image}`);
    assert.ok(bytes.length <= 300 * 1024, `${card.id}: ${bytes.length}`);
    const { data, width, height } = jpeg.decode(bytes, { useTArray: true });
    assert.equal(width * 5, height * 4);
    const ink = card.surface!.ink;
    const inkLuminance = luminance(parseInt(ink.slice(1, 3), 16), parseInt(ink.slice(3, 5), 16), parseInt(ink.slice(5, 7), 16));
    // A named card's top band holds its name and its left edge the stripe; no card text is drawn there.
    const top = card.ataturk!.locale ? Math.round(height * 0.1) : 0;
    const left = card.ataturk!.locale ? Math.round(width * 0.04) : 0;
    let worst = Infinity;
    for (let y = top; y < height; y++) {
      for (let x = left; x < width; x++) {
        const at = (y * width + x) * 4;
        const paper = luminance(data[at], data[at + 1], data[at + 2]);
        worst = Math.min(worst, (Math.max(paper, inkLuminance) + 0.05) / (Math.min(paper, inkLuminance) + 0.05));
      }
    }
    assert.ok(worst >= 4.5, `${card.id}: ${worst.toFixed(2)}`);
  }
});

test("a card's name keeps AA contrast on its paper", () => {
  const generator = readFileSync("scripts/generate-ataturk-cards.mjs", "utf8");
  const names = [...generator.matchAll(/background: "(#\w{6})", tone: "#\w{6}", label: "(#\w{6})"/g)].map((m) => [m[1], m[2]]);
  const principles = [...generator.matchAll(/\["\w+", "(#\w{6})", "#\w{6}", "(#\w{6})"\]/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual([names.length, principles.length], [5, 6]);
  for (const [paper, label] of [...names, ...principles]) assert.ok(contrast(paper, label) >= 4.5, `${label} on ${paper}`);
  // The generator and the registry must agree on the paper.
  for (const { background } of [...ATATURK_REFORMS, ...ATATURK_PRINCIPLES]) assert.ok(generator.includes(background), background);
});

test("a named card changes language with the site; others stay", () => {
  assert.equal(withAtaturkLocale("ataturk-harf-tr", "de"), "ataturk-harf-de");
  assert.equal(withAtaturkLocale("ataturk-cream", "de"), "ataturk-cream");
  assert.equal(withAtaturkLocale("mindot-yellow", "de"), "mindot-yellow");
  assert.equal(ataturkLabelLocale("ataturk-laiklik-fr"), "fr");
  assert.equal(ataturkLabelLocale("ataturk-night"), null);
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
  for (const { source } of [...ATATURK_CARDS, ...ATATURK_REFORMS]) if (source) assert.ok(credits.includes(source.page), source.file);
});
