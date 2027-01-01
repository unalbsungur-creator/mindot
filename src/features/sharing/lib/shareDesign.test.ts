import assert from "node:assert/strict";
import { existsSync, statSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { shareBackgroundLayouts, cardShareLayout, wallShareLayout } from "./shareDesign";

describe("share design", () => {
  it("has a prepared background of the right size for every layout", () => {
    for (const layout of shareBackgroundLayouts()) {
      const file = path.join(process.cwd(), "public/images/share", `${layout.background}.png`);
      assert.ok(existsSync(file), `${layout.background}: run scripts/generate-share-backgrounds.ts`);
      const png = readFileSync(file);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [layout.width, layout.height], layout.background);
      assert.ok(statSync(file).size < 400 * 1024, `${layout.background} is small enough to inline`);
    }
  });

  it("keeps the card area, the slogan and the divider inside the panel, in that order", () => {
    for (const format of ["square", "story"]) {
      for (const layout of [cardShareLayout(format)!, wallShareLayout(format)!]) {
        const { panel, cards, slogan, divider, domain } = layout;
        assert.ok(cards.x >= panel.x && cards.x + cards.width <= panel.x + panel.width, layout.background);
        assert.ok(cards.y >= panel.y, layout.background);
        assert.ok(cards.y + cards.height < slogan.centerY - slogan.fontSize / 2, layout.background);
        assert.ok(slogan.centerY < divider.y && divider.y < domain.centerY, layout.background);
        assert.ok(domain.centerY + domain.fontSize < panel.y + panel.height, layout.background);
      }
    }
  });

  it("leaves the print master to its own composition", () => {
    assert.equal(cardShareLayout("print"), null);
    assert.equal(wallShareLayout("print"), null);
  });
});
