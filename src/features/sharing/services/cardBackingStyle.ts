import type { CSSProperties } from "react";
import { PDF_COLORS } from "@/features/memories/services/pdfPalette";
import type { NoteTemplate } from "@/features/notes/types";

/** The part of cardBacking.ts with no server imports, shared with the browser preview. */
export type CardBacking = "card" | "content" | null;

/** How far a `contentArea`-sized backing reaches past it, as a fraction of the card's size. */
const CONTENT_BACKING_BLEED = 0.04;
/** Where a frame's edges are sampled (and how far a card-sized backing stays inside them), as a fraction of the card. */
const EDGE_INSET = 0.015;
/** At or below this alpha a pixel counts as see-through. */
const TRANSPARENT_ALPHA = 32;

/** Which backing a see-through card needs, from its artwork's alpha at a fraction of its width and height. */
export function cardBackingFromAlpha(template: NoteTemplate, alphaAt: (fx: number, fy: number) => number): CardBacking {
  const area = template.contentArea!;
  const centreX = (parseFloat(area.left) + parseFloat(area.width) / 2) / 100;
  const centreY = (parseFloat(area.top) + parseFloat(area.height) / 2) / 100;
  if (alphaAt(centreX, centreY) > TRANSPARENT_ALPHA) return null;
  const edges: [number, number][] = [[0.5, EDGE_INSET], [0.5, 1 - EDGE_INSET], [EDGE_INSET, 0.5], [1 - EDGE_INSET, 0.5]];
  return edges.every(([x, y]) => alphaAt(x, y) === 255) ? "card" : "content";
}

/** The backing layer's absolute position and colour inside a `position: relative` box the card's own size. */
export function cardBackingStyle(backing: Exclude<CardBacking, null>, template: NoteTemplate, width: number, height: number): CSSProperties {
  if (backing === "card") {
    const inset = width * EDGE_INSET;
    return { position: "absolute", left: inset, top: inset, width: width - inset * 2, height: height - inset * 2, background: PDF_COLORS.canvas };
  }
  const area = template.contentArea!;
  return {
    position: "absolute",
    left: (parseFloat(area.left) / 100 - CONTENT_BACKING_BLEED) * width,
    top: (parseFloat(area.top) / 100 - CONTENT_BACKING_BLEED) * height,
    width: (parseFloat(area.width) / 100 + CONTENT_BACKING_BLEED * 2) * width,
    height: (parseFloat(area.height) / 100 + CONTENT_BACKING_BLEED * 2) * height,
    background: PDF_COLORS.canvas,
    borderRadius: width * 0.03,
  };
}
