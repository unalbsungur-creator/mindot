import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findMismatches, parseChanges, toCsv } from "./languageScan";

const card = (id: string, content: string, language: string) => ({ id, content, language, status: "approved" });

describe("card language scan", () => {
  it("lists only cards whose text says another language", () => {
    const found = findMismatches([
      card("de-as-tr", "Freiheit besteht aus Not.", "tr"),
      card("tr-as-en", "Merhaba Dünya", "en"),
      card("right", "Small steps every day.", "en"),
      card("unclear", "Anne", "de"),
    ]);
    assert.deepEqual(found.map((row) => [row.id, row.stored, row.detected]), [["de-as-tr", "tr", "de"], ["tr-as-en", "en", "tr"]]);
  });

  it("writes a CSV the fix script reads back, with no cell a spreadsheet would run", () => {
    const rows = findMismatches([card("a", '=HYPERLINK("x"); die Welt ist schön und gut\nund mehr und mehr und mehr', "tr")]);
    const csv = toCsv(rows);
    assert.equal(rows[0].excerpt.length, 40);
    assert.ok(csv.includes(`;"'=HYPERLINK(""x""); die Welt`), csv);
    assert.deepEqual(parseChanges(csv), [{ id: "a", stored: "tr", detected: "de" }]);
  });

  it("refuses a file it does not understand", () => {
    assert.throws(() => parseChanges("id,language\n1,de"));
    const header = toCsv([]);
    assert.throws(() => parseChanges(`${header}a;x;tr;xx;1;approved\r\n`));
    assert.throws(() => parseChanges(`${header}a;x;tr;de;1;approved\r\na;x;tr;de;1;approved\r\n`));
    assert.deepEqual(parseChanges(header), []);
  });
});
