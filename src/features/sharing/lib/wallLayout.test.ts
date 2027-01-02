import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { wallShareLayout } from "./shareDesign";
import { layoutWallCards, MAX_CARD_WIDTH, MAX_WALL_CARDS, type WallFormat, type WallLayout } from "./wallLayout";

const FORMATS: WallFormat[] = ["square", "story", "og"];
const areaOf = (format: WallFormat) => wallShareLayout(format)!.cards;
const gapOf = (format: WallFormat) => wallShareLayout(format)!.panel.width * 0.025;
const lay = (format: WallFormat, aspects: number[]) => layoutWallCards(format, aspects, areaOf(format), gapOf(format));
const same = (n: number, aspect = 1) => Array.from({ length: n }, () => aspect);
// Square, portrait, and the tallest card there is (a long polaroid, about 2.1 × its width).
const MIXES = [same(8), same(8, 1.25), [1.25, 1, 1.25, 1, 2.1, 0.6, 1.25, 1.5], same(8, 2.1)];

const rowsOf = (layout: WallLayout) => {
  const rows: number[][] = [];
  for (const card of layout.cards) (rows[card.row] ??= []).push(card.index);
  return rows;
};

describe("wall layout", () => {
  for (const format of FORMATS) {
    it(`${format}: draws every card up to the maximum, whole and inside the card area, never overlapping`, () => {
      const area = areaOf(format);
      for (const mix of MIXES) {
        for (let n = 1; n <= MAX_WALL_CARDS[format]; n++) {
          const layout = lay(format, mix.slice(0, n));
          assert.equal(layout.cards.length, n, `${n} cards`);
          assert.deepEqual(layout.excluded, []);
          assert.deepEqual(layout.cards.map((c) => c.index), mix.slice(0, n).map((_, i) => i), "row-major input order");
          for (const card of layout.cards) {
            assert.equal(card.width, layout.cardWidth, "one width for every card");
            assert.ok(Math.abs(card.height - card.width * mix[card.index]) < 0.01, "its own shape, never cut");
            assert.ok(card.x >= area.x - 0.01 && card.x + card.width <= area.x + area.width + 0.01, "inside the sides");
            assert.ok(card.y >= area.y - 0.01 && card.y + card.height <= area.y + area.height + 0.01, "inside top and bottom");
          }
          for (const [i, a] of layout.cards.entries()) {
            for (const b of layout.cards.slice(i + 1)) {
              assert.ok(a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01 || b.y + b.height <= a.y + 0.01, "no overlap");
            }
          }
        }
      }
    });

    it(`${format}: never more than ${MAX_WALL_CARDS[format]} cards`, () => {
      const layout = lay(format, same(MAX_WALL_CARDS[format] + 2));
      assert.equal(layout.cards.length, MAX_WALL_CARDS[format]);
      assert.deepEqual(layout.excluded, [MAX_WALL_CARDS[format], MAX_WALL_CARDS[format] + 1]);
    });
  }

  it("centres a lone card, never wider than the maximum", () => {
    const layout = lay("story", [0.5]);
    assert.ok(layout.cardWidth <= MAX_CARD_WIDTH);
    const area = areaOf("story");
    assert.ok(Math.abs(layout.cards[0].x + layout.cardWidth / 2 - (area.x + area.width / 2)) < 0.01);
  });

  it("draws all four portrait cards on a square, as 2 × 2", () => {
    assert.deepEqual(rowsOf(lay("square", same(4, 1.25))), [[0, 1], [2, 3]]);
  });

  it("uses three columns for six on a square, and centres a shorter last row", () => {
    assert.deepEqual(rowsOf(lay("square", same(6, 1.25))), [[0, 1, 2], [3, 4, 5]]);
    const five = lay("square", same(5, 1.25));
    const area = areaOf("square");
    const last = five.cards.filter((card) => card.row === 1);
    const middle = (last[0].x + last.at(-1)!.x + five.cardWidth) / 2;
    assert.ok(Math.abs(middle - (area.x + area.width / 2)) < 0.01);
  });

  it("lays out nothing for no cards", () => {
    assert.deepEqual(lay("story", []), { cards: [], columns: 0, cardWidth: 0, excluded: [] });
  });
});
