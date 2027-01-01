import { ImageResponse } from "next/og";
import { randomFromAlphabet } from "@/lib/randomCode";
import type { FontAdminDeps } from "../admin";
import { UPLOADED_FONT_PREFIX } from "../types";
import { cardFontRepository } from "./repository";
import { fontStorage } from "./storage";

/** The same engine and text the cards are drawn with, so a file it can't read is refused at upload. */
async function trialRender(bytes: Uint8Array): Promise<void> {
  const response = new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", fontFamily: "Trial", fontSize: 24 }}>
      Söyleyemediğin bir söz, ığdır şövalyesi çöpçü. ABCÇĞİÖŞÜ 0123456789
    </div>,
    { width: 400, height: 120, fonts: [{ name: "Trial", data: Uint8Array.from(bytes).buffer, weight: 400, style: "normal" }] }
  );
  await response.arrayBuffer();
}

export const fontAdminDeps: FontAdminDeps = {
  repository: cardFontRepository,
  storage: fontStorage,
  trialRender,
  newId: () => `${UPLOADED_FONT_PREFIX}${randomFromAlphabet(12).toLowerCase()}`,
};
