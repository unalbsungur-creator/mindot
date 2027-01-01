"use client";

import { loadUploadedFont } from "@/features/fonts/client/useCardFont";
import { getCardFont } from "@/features/fonts/registry";
import { isUploadedFontId } from "@/features/fonts/types";
import { getNoteTemplate } from "@/features/notes/config/templates";
import { cardBackingFromAlpha, type CardBacking } from "@/features/sharing/services/cardBackingStyle";
import { noteFontFace } from "@/features/sharing/services/noteCardSatori";
import { SHARE_FONT_FAMILY, SHARE_FONT_FILES } from "@/features/sharing/services/shareFontFiles";
import type { NoteTextFontFamily } from "@/features/notes/types";
import { PDF_SLOGAN_LETTER_SPACING_EM } from "../lib/pdfDownloadLayout";

/** Keeps the share fonts apart from any page font of the same name. */
export const PREVIEW_FONT_PREFIX = "Preview ";

const faces = new Map<string, Promise<void>>();

/**
 * The very WOFF files the download is drawn with, so lines measure and break
 * the same — only those this card needs: the page's own two (Noto Sans) and the
 * card's typeface.
 */
export async function loadPreviewFonts(fontFamily: NoteTextFontFamily): Promise<void> {
  // An uploaded font's numbers come from the server before anything is measured.
  if (isUploadedFontId(fontFamily)) await loadUploadedFont(fontFamily);
  const own = noteFontFace(fontFamily);
  const added = getCardFont(fontFamily);
  const needed = [
    ...SHARE_FONT_FILES.filter(({ name, weight }) => name === SHARE_FONT_FAMILY || (name === own.name && weight === own.weight)),
    ...(added ? [{ name: own.name, file: added.engineUrl, weight: added.weight }] : []),
  ];
  await Promise.all(
    needed.map(({ name, file, weight }) => {
      let loaded = faces.get(file);
      if (!loaded) {
        loaded = new FontFace(`${PREVIEW_FONT_PREFIX}${name}`, `url(${file})`, { weight: String(weight) }).load().then((face) => {
          document.fonts.add(face);
        });
        loaded.catch(() => faces.delete(file));
        faces.set(file, loaded);
      }
      return loaded;
    })
  );
}

/** The slogan's width in bold Noto Sans with its letter spacing — the canvas twin of `sloganMeasure` on the server. */
export function canvasSloganMeasure(): (text: string, fontSize: number) => number {
  const context = document.createElement("canvas").getContext("2d")!;
  return (text, fontSize) => {
    context.font = `700 100px "${PREVIEW_FONT_PREFIX}Noto Sans"`;
    return (context.measureText(text).width * fontSize) / 100 + [...text].length * PDF_SLOGAN_LETTER_SPACING_EM * fontSize;
  };
}

const backings = new Map<string, Promise<CardBacking>>();

/** `cardBackingFor` in the browser: the same rule on the same artwork's alpha. */
export function previewCardBacking(templateId: string): Promise<CardBacking> {
  const template = getNoteTemplate(templateId);
  if (!template.image || !template.contentArea || template.surface) return Promise.resolve(null);
  let cached = backings.get(template.id);
  if (!cached) {
    cached = new Promise<CardBacking>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        resolve(
          cardBackingFromAlpha(template, (fx, fy) => {
            const x = Math.min(canvas.width - 1, Math.max(0, Math.round(fx * canvas.width)));
            const y = Math.min(canvas.height - 1, Math.max(0, Math.round(fy * canvas.height)));
            return context.getImageData(x, y, 1, 1).data[3];
          })
        );
      };
      image.onerror = reject;
      image.src = template.image!;
    });
    cached.catch(() => backings.delete(template.id));
    backings.set(template.id, cached);
  }
  return cached;
}

/** Thumbnails are drawn one per frame, so opening the window is never blocked by all twelve. */
const queue: (() => void)[] = [];
let scheduled = false;

function drain() {
  queue.shift()?.();
  if (queue.length > 0) requestAnimationFrame(() => setTimeout(drain));
  else scheduled = false;
}

/** Runs `task` after the ones queued before it; returns how to take it back. */
export function enqueuePreview(task: () => void): () => void {
  queue.push(task);
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(() => setTimeout(drain));
  }
  return () => {
    const index = queue.indexOf(task);
    if (index >= 0) queue.splice(index, 1);
  };
}
