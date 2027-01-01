import type { NoteTemplate, NoteTextAlign } from "../types";

/**
 * The Atatürk cards: four 4:5 flat cards whose paper carries a public-domain
 * portrait as a faint watermark. Each is an ordinary registry entry, so every
 * surface draws them with the flat-card code it already has (`surface`,
 * `image`, `contentArea`) and no migration or renderer of their own exists.
 * The artwork comes from `scripts/generate-ataturk-cards.mjs`.
 */

export interface PortraitSource {
  /** File name on Wikimedia Commons. */
  file: string;
  page: string;
  /** The copyright templates the file page declares. */
  license: string;
  /** null: the file page names none. */
  photographer: string | null;
  year: string;
}

function commons(file: string, license: string, photographer: string | null, year: string): PortraitSource {
  return { file, page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`, license, photographer, year };
}

/** In the order the cards are offered. */
export const ATATURK_CARDS = [
  {
    key: "cream",
    background: "#F4EBDD",
    ink: "#2B2B2B",
    source: commons("Atatürk in Kocatepe before the start of the Great Offensive, August 30, 1922.jpg", "PD-TR, PD-US-expired, PD-old", "Etem Tem", "1922"),
  },
  { key: "white", background: "#FFFDF8", ink: "#2B2B2B", source: commons("Mustafa Kemal Atatürk.png", "PD-TR", null, "1923") },
  {
    key: "parchment",
    background: "#EADCBD",
    ink: "#2B2014",
    source: commons(
      "Portret van de Turkse leider Mustafa Kemal Ataturk (Atatürk Kemal Pascha) (1881-1938) in westers, SFA003017837.jpg",
      "PD-US, PD-anon-70-EU",
      null,
      "1925–1938"
    ),
  },
  { key: "night", background: "#14233A", ink: "#F4EDE0", source: commons("Mustafa Kemal (c. 1925).jpg", "PD-Turkey-anon, PD-US-expired", null, "1925") },
] as const;

/** The text box ends above the portrait's face on every card. */
const CONTENT_AREA = { top: "6%", left: "8%", width: "84%", height: "50%" } as const;

export const ataturkCards: NoteTemplate[] = ATATURK_CARDS.map(({ key, background, ink }): NoteTemplate => ({
  id: `ataturk-${key}`,
  name: `Atatürk ${key}`,
  paper: "white",
  shape: "sticky",
  attachment: "none",
  font: "sans",
  category: "standard",
  collection: "ataturk",
  image: `/images/cards/ataturk/${key}.jpg`,
  imageWidth: 600,
  imageHeight: 750,
  contentArea: CONTENT_AREA,
  contentTextSize: "spacious",
  surface: { background, ink },
}));

const IDS = new Set(ataturkCards.map((card) => card.id));

export function isAtaturkCard(templateId: string | null | undefined): boolean {
  return IDS.has(templateId ?? "");
}

/**
 * The alignment a writing form shows and sends: an Atatürk design starts
 * centred until the writer picks one. The stored `auto` keeps its meaning (the
 * card draws left), so cards written before this are drawn as they were.
 */
export function formTextAlign(picked: NoteTextAlign, templateId: string): NoteTextAlign {
  return picked === "auto" && isAtaturkCard(templateId) ? "center" : picked;
}

/** A card drawn on, or asking to move to, an Atatürk design — what moderation labels and filters. */
export function isAtaturkMessage(message: { templateId: string; pendingTemplateId?: string | null }): boolean {
  return isAtaturkCard(message.templateId) || isAtaturkCard(message.pendingTemplateId);
}
