"use client";

import { useEffect, useSyncExternalStore } from "react";
import { registerCardFont } from "../registry";
import { cardFontFamilyName, isUploadedFontId, type CardFontDef } from "../types";

const loading = new Map<string, Promise<void>>();
/** Fonts whose load has ended, successfully or not. */
const settled = new Set<string>();
const listeners = new Set<() => void>();

function settle(id: string): void {
  settled.add(id);
  for (const listener of listeners) listener();
}

/**
 * An uploaded font's numbers and file, once per tab: measured and drawn
 * together, so a card is never laid out in one font and shown in another.
 */
export function loadUploadedFont(id: string): Promise<void> {
  let pending = loading.get(id);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(`/api/fonts/${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error(`Font ${id}: ${response.status}`);
      const def = (await response.json()) as CardFontDef;
      // The numbers first: if only the file fails, the card is still laid out with them.
      registerCardFont(def);
      const face = await new FontFace(cardFontFamilyName(id), `url(${def.webUrl})`, { weight: String(def.weight) }).load();
      document.fonts.add(face);
      settle(id);
    })();
    // A failed load must not leave a card blank: it is shown in a fallback font.
    pending.catch(() => {
      loading.delete(id);
      settle(id);
    });
    loading.set(id, pending);
  }
  return pending;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Whether a card may be laid out and shown yet. Only an uploaded font is ever
 * not ready; the server render and the first client render both say so, so the
 * two always agree.
 */
export function useCardFont(id: string): boolean {
  const uploaded = isUploadedFontId(id);
  const isReady = useSyncExternalStore(
    subscribe,
    () => !uploaded || settled.has(id),
    () => !uploaded
  );
  useEffect(() => {
    if (uploaded && !isReady) loadUploadedFont(id).catch(() => undefined);
  }, [id, uploaded, isReady]);
  return isReady;
}
