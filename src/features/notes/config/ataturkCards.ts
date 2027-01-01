import { locales, type Locale } from "@/i18n/config";
import type { NoteTemplate, NoteTextAlign } from "../types";
import labels from "./ataturkLabels.json";

/**
 * The Atatürk cards, 4:5 flat cards whose paper carries a faint watermark: four
 * public-domain portraits, five reforms (an archive photograph, or our own
 * drawing) and the six principles (our own drawings). Reform and principle
 * cards name themselves along the top edge in the language they were written
 * in; that language is part of the design id (`ataturk-<key>-<locale>`), so no
 * column holds it. Each is an ordinary registry entry, so every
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

/** The reforms, in order; `source` null: drawn by us (`scripts/ataturk-motifs.mjs`). */
export const ATATURK_REFORMS = [
  {
    key: "harf",
    background: "#4A1722",
    ink: "#F6EFE2",
    source: commons("Mustafa Kemal harf devriminde.jpg", "PD-TR, PD-US-expired", null, "1928"),
  },
  { key: "sapka", background: "#3D4426", ink: "#F6EFE2", source: commons("Hat Law Izmir.jpg", "PD-TR", null, "1925") },
  { key: "kadin", background: "#6E432E", ink: "#FBF3E6", source: commons("Sati Kadin at the rostrum of TBMM.jpg", "PD-TR", null, "1935") },
  {
    key: "cumhuriyet",
    background: "#DEDACB",
    ink: "#262318",
    source: commons("I.-Türkiye-Büyük-Millet-Meclisi-Ankara-1920.jpg", "PD-Ottoman", null, "1920"),
  },
  { key: "olcu", background: "#10393F", ink: "#EAF4F1", source: null },
] as const;

export const ATATURK_PRINCIPLES = [
  { key: "cumhuriyetcilik", background: "#FBE9D2", ink: "#2B2118" },
  { key: "laiklik", background: "#DBEFEF", ink: "#122A2C" },
  { key: "halkcilik", background: "#ECE3F2", ink: "#261B30" },
  { key: "inkilapcilik", background: "#DFE8F5", ink: "#132136" },
  { key: "devletcilik", background: "#E8EFDA", ink: "#1F2A12" },
  { key: "milliyetcilik", background: "#F8E0DE", ink: "#301414" },
] as const;

export type AtaturkGroup = "portrait" | "reform" | "principle";
export const ATATURK_GROUPS: readonly AtaturkGroup[] = ["portrait", "reform", "principle"];

type LabelledKey = keyof typeof labels;

/** The name a reform or principle card carries, as its artwork shows it. */
export function ataturkLabel(key: string, locale: Locale): string {
  return labels[key as LabelledKey][locale];
}

/** The text box ends above the watermark's face on every card; under a name it starts lower. */
const CONTENT_AREA = { top: "6%", left: "8%", width: "84%", height: "50%" } as const;
const LABELLED_CONTENT_AREA = { top: "9%", left: "8%", width: "84%", height: "48%" } as const;

function template(id: string, background: string, ink: string, ataturk: NonNullable<NoteTemplate["ataturk"]>): NoteTemplate {
  return {
    id,
    name: `Atatürk ${id.slice("ataturk-".length)}`,
    paper: "white",
    shape: "sticky",
    attachment: "none",
    font: "sans",
    category: "standard",
    collection: "ataturk",
    ataturk,
    image: `/images/cards/ataturk/${id.slice("ataturk-".length)}.jpg`,
    imageWidth: 600,
    imageHeight: 750,
    contentArea: ataturk.locale ? LABELLED_CONTENT_AREA : CONTENT_AREA,
    contentTextSize: "spacious",
    surface: { background, ink },
  };
}

function labelled(group: AtaturkGroup, cards: readonly { key: string; background: string; ink: string }[]): NoteTemplate[] {
  return cards.flatMap(({ key, background, ink }) =>
    locales.map((locale) => template(`ataturk-${key}-${locale}`, background, ink, { group, key, locale }))
  );
}

export const ataturkCards: NoteTemplate[] = [
  ...ATATURK_CARDS.map(({ key, background, ink }) => template(`ataturk-${key}`, background, ink, { group: "portrait", key })),
  ...labelled("reform", ATATURK_REFORMS),
  ...labelled("principle", ATATURK_PRINCIPLES),
];

const BY_ID = new Map(ataturkCards.map((card) => [card.id, card]));

/** The language a card's name is written in; null for a card without one. */
export function ataturkLabelLocale(templateId: string): Locale | null {
  return BY_ID.get(templateId)?.ataturk?.locale ?? null;
}

/** The same design named in `locale`; any other design as it is. */
export function withAtaturkLocale(templateId: string, locale: Locale): string {
  const ataturk = BY_ID.get(templateId)?.ataturk;
  return ataturk?.locale ? `ataturk-${ataturk.key}-${locale}` : templateId;
}


export function isAtaturkCard(templateId: string | null | undefined): boolean {
  return BY_ID.has(templateId ?? "");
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
