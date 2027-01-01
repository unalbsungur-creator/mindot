/** The typefaces added after the original eight: shipped ones and the ones an admin uploads. */
export const CARD_FONT_CATEGORIES = ["hand", "elegant", "modern", "decorative"] as const;
export type CardFontCategory = (typeof CARD_FONT_CATEGORIES)[number];

/** What every surface needs to lay a card out and draw it in a face. Plain data: it travels to the browser. */
export interface CardFontDef {
  id: string;
  name: string;
  weight: 400 | 700;
  /** Advance width per character of NOTE_FONT_CHARSET, thousandths of an em, comma separated (0 = no glyph). */
  advances: string;
  /** How much larger than Noto Sans the face is set to read the same (small x-height). Never below 1. */
  sizeFactor: number;
  lineHeight: number;
  /** The file the browser shows it with, and the one Satori (share images, PDF, JPG) reads. */
  webUrl: string;
  engineUrl: string;
}

export const UPLOADED_FONT_PREFIX = "u-";
export const isUploadedFontId = (id: string): boolean => id.startsWith(UPLOADED_FONT_PREFIX);

/** The CSS / Satori family name of a card font — never a real family's, so a page or system font can't stand in for it. */
export const cardFontFamilyName = (id: string): string => `MF ${id}`;
