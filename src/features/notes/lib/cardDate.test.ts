import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatPdfDownloadDate } from "@/features/memories/lib/pdfDownloadDate";
import { CARD_DATE_TIME_ZONE, formatCardDate } from "./cardDate";

/** [stored UTC instant, the day in Türkiye] — the 00:00–03:00 window and its edges, across a year end. */
const CASES: [string, string][] = [
  ["2026-12-16T20:59:59.000Z", "16.12.2026"], // 23:59 TSİ
  ["2026-12-16T21:00:00.000Z", "17.12.2026"], // 00:00 TSİ
  ["2026-12-16T22:30:00.000Z", "17.12.2026"], // 01:30 TSİ
  ["2026-12-16T23:59:59.000Z", "17.12.2026"], // 02:59 TSİ
  ["2026-12-31T21:30:00.000Z", "01.01.2027"],
  ["2026-07-01T21:30:00.000Z", "02.07.2026"], // no summer time: still UTC+3
];

describe("card date", () => {
  it("is the day in Türkiye, not the UTC day", () => {
    for (const [iso, day] of CASES) assert.equal(formatCardDate(iso), day, iso);
  });

  it("gives the PDF's long format the same day", () => {
    assert.equal(formatPdfDownloadDate(new Date("2026-12-31T21:30:00.000Z"), "en", CARD_DATE_TIME_ZONE), formatPdfDownloadDate(new Date("2027-01-01T12:00:00.000Z"), "en", "UTC"));
  });
});
