import type { CardColorKey, CardFormat, NoteTemplate } from "../types";

/**
 * The MINDOT card: one flat colored paper with the MINDOT signature, in
 * twelve colors and two formats. Every combination is an ordinary registry
 * entry, so the color and the format are stored where the design always was
 * (`messages.template_id`) and the server accepts exactly these.
 *
 * Nothing about the portrait format is MINDOT's own: any entry with `image`,
 * `contentArea` and a 4:5 `imageWidth`/`imageHeight` is a portrait card on
 * every surface (a future watermarked portrait card is just such an entry).
 */

/** `ink` is the message's and the signature's color; each pair passes WCAG AA (mindotCards.test.ts). */
export const CARD_COLORS: readonly { key: CardColorKey; background: string; ink: string }[] = [
  { key: "yellow", background: "#F6DC7E", ink: "#2B2B2B" },
  { key: "cream", background: "#F4EBDD", ink: "#2B2B2B" },
  { key: "kraft", background: "#CDAA7D", ink: "#2B2014" },
  { key: "sky", background: "#CFE3F0", ink: "#1E2A38" },
  { key: "mint", background: "#D4EADB", ink: "#1E2E24" },
  { key: "pink", background: "#F6D6DC", ink: "#3A2A30" },
  { key: "lavender", background: "#E1D9F2", ink: "#2A2540" },
  { key: "peach", background: "#F9D3B8", ink: "#3A2A20" },
  { key: "white", background: "#FFFDF8", ink: "#2B2B2B" },
  // White on this orange is 2.9:1, below AA — dark ink instead.
  { key: "orange", background: "#F2761E", ink: "#1F1308" },
  { key: "night", background: "#14233A", ink: "#F4EDE0" },
  { key: "anthracite", background: "#2E3238", ink: "#F4EDE0" },
];

export const CARD_FORMATS: readonly CardFormat[] = ["square", "portrait"];

/**
 * The MINDOT signature at the bottom centre — a dot and the letter-spaced
 * name — in px at the card's baseline width (176), from the bottom edge up.
 * `Note.tsx` and `MemoryNoteCard` both draw from these.
 */
export const CARD_MARK = { bottom: 8, textPx: 6.5, textHeight: 8, gap: 2.5, dot: 5, letterSpacingEm: 0.36 } as const;

export function mindotTemplateId(color: CardColorKey, format: CardFormat): string {
  return format === "portrait" ? `mindot-${color}-portrait` : `mindot-${color}`;
}

/** The design a new card starts with. */
export const DEFAULT_TEMPLATE_ID = mindotTemplateId("yellow", "square");

/** The paper grain and the text box (above the signature) per format. */
const FORMATS: Record<CardFormat, { image: string; height: number; contentArea: NonNullable<NoteTemplate["contentArea"]> }> = {
  square: { image: "/images/cards/paper-square.png", height: 600, contentArea: { top: "8%", left: "8%", width: "84%", height: "74%" } },
  portrait: { image: "/images/cards/paper-portrait.png", height: 750, contentArea: { top: "7%", left: "8%", width: "84%", height: "78%" } },
};

export const mindotCards: NoteTemplate[] = CARD_COLORS.flatMap(({ key, background, ink }) =>
  CARD_FORMATS.map((format): NoteTemplate => ({
    id: mindotTemplateId(key, format),
    name: `MINDOT ${key}${format === "portrait" ? " portrait" : ""}`,
    paper: "white",
    shape: "sticky",
    attachment: "none",
    font: "sans",
    category: "standard",
    image: FORMATS[format].image,
    imageWidth: 600,
    imageHeight: FORMATS[format].height,
    contentArea: FORMATS[format].contentArea,
    contentTextSize: "spacious",
    surface: { background, ink },
    mindot: { color: key, format },
  }))
);
