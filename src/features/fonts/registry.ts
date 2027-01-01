/**
 * The card fonts this process (a Worker isolate or a browser tab) knows how to
 * lay out: the shipped ones from the start, an uploaded one once it has been
 * loaded (server/prepare.ts on the server, client/useCardFont.ts in the
 * browser). The original eight choices are not here — lib/cardText.ts and the
 * renderers keep their own tables for them.
 */
import { NOTE_FONT_CHARSET } from "@/features/notes/lib/noteFontMetrics.generated";
import { BUILTIN_CARD_FONTS } from "./builtin.generated";
import type { CardFontDef } from "./types";

export interface RegisteredCardFont extends CardFontDef {
  /** Code point → advance in em. */
  widths: Map<number, number>;
}

const fonts = new Map<string, RegisteredCardFont>();
const codePoints = [...NOTE_FONT_CHARSET].map((ch) => ch.codePointAt(0)!);

export function registerCardFont(def: CardFontDef): void {
  const widths = new Map<number, number>();
  def.advances.split(",").forEach((value, index) => {
    const advance = Number(value);
    if (advance > 0) widths.set(codePoints[index], advance / 1000);
  });
  fonts.set(def.id, { ...def, widths });
}

export const getCardFont = (id: string): RegisteredCardFont | undefined => fonts.get(id);

for (const def of BUILTIN_CARD_FONTS) registerCardFont(def);
