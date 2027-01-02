import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { currentYear, formatDate, formatDateTime } from "./formatDate";

const zone = process.env.TZ;

describe("page dates", () => {
  after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it("reads the same in every runtime zone, in the page's language", () => {
    // 22:30 UTC on New Year's Eve is already the next year in Istanbul.
    const moment = "2026-12-31T22:30:00.000Z";
    for (const TZ of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
      process.env.TZ = TZ;
      assert.equal(formatDateTime(moment, "tr"), "01.01.2027 01:30", TZ);
      assert.equal(formatDateTime(moment, "en"), "01/01/2027, 01:30", TZ);
      assert.equal(formatDate(moment, "de"), "01.01.2027", TZ);
      assert.equal(formatDate(moment, "fr"), "01/01/2027", TZ);
      assert.equal(currentYear(new Date(moment)), 2027, TZ);
    }
  });

  // React #418: a date worded by the runtime's own zone or language.
  it("is the only way a page words a date", () => {
    const src = path.join(process.cwd(), "src");
    const offenders = (readdirSync(src, { recursive: true }) as string[])
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => /\.toLocale(?:Date|Time)String\(|Date\([^()\n]*(?:\([^()\n]*\))?[^()\n]*\)\.toLocaleString\(|new Date\(\)\.getFullYear\(\)/.test(readFileSync(path.join(src, file), "utf8")))
      .filter((file) => !file.endsWith(`memories${path.sep}lib${path.sep}identifiers.ts`));
    assert.deepEqual(offenders, []);
  });
});
