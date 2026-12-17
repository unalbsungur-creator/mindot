import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { decode } from "jpeg-js";
import { decodePng } from "@/lib/assets/png";
import { pngToJpeg } from "./jpeg";

describe("memory image JPEG", () => {
  it("keeps the picture's size and pixels", () => {
    const file = readFileSync("public/images/standard/web/classic-mindot.png");
    const png = decodePng(file);
    const jpeg = pngToJpeg(Uint8Array.from(file).buffer);
    const back = decode(jpeg, { useTArray: true, formatAsRGBA: true });
    assert.equal(back.width, png.header.width);
    assert.equal(back.height, png.header.height);
    const centre = (png.header.width * Math.floor(png.header.height / 2) + Math.floor(png.header.width / 2)) * 4;
    for (let channel = 0; channel < 3; channel++) assert.ok(Math.abs(back.data[centre + channel] - png.rgba[centre + channel]) < 16);
  });
});
