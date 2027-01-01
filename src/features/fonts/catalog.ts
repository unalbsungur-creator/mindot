/**
 * Every font a card can be written in — the original eight, the shipped ones
 * and the uploaded ones — with the admin's settings applied. Pure: the rows are
 * passed in.
 */
import type { LegacyTextFont } from "@/features/notes/types";
import { BUILTIN_CARD_FONTS } from "./builtin.generated";
import { BUILTIN_FONT_NAME_PATHS } from "./namePaths.generated";
import { CARD_FONT_CATEGORIES, isUploadedFontId, type CardFontCategory } from "./types";

/** The default, which is what a card without a choice gets — it can't be switched off. */
export const DEFAULT_CARD_FONT = "modern";

const LEGACY: { id: LegacyTextFont; category: CardFontCategory }[] = [
  { id: "modern", category: "modern" },
  { id: "bold", category: "modern" },
  { id: "typewriter", category: "modern" },
  { id: "mono", category: "modern" },
  { id: "classic", category: "elegant" },
  { id: "serif", category: "elegant" },
  { id: "elegant", category: "elegant" },
  { id: "handwritten", category: "hand" },
];

export interface FontSettingsRow {
  id: string;
  category: string;
  enabled: boolean;
  position: number;
  name: string | null;
  namePath: string | null;
  nameViewBox: string | null;
  sourceNote: string | null;
}

export interface CatalogFont {
  id: string;
  source: "legacy" | "builtin" | "uploaded";
  /** Absent for the original eight, whose names are translated. */
  name: string | null;
  /** The name drawn in the face itself; absent for the original eight, drawn with the page's own fonts. */
  namePath: { d: string; viewBox: string } | null;
  category: CardFontCategory;
  enabled: boolean;
  position: number;
  sourceNote: string | null;
}

/** In category order, and inside a category in the admin's order. */
export function fontCatalog(rows: readonly FontSettingsRow[]): CatalogFont[] {
  const settings = new Map(rows.map((row) => [row.id, row]));
  const shipped = [
    ...LEGACY.map(({ id, category }) => ({ id: id as string, source: "legacy" as const, name: null, namePath: null, category })),
    ...BUILTIN_CARD_FONTS.map(({ id, name, category }) => ({ id, source: "builtin" as const, name, namePath: BUILTIN_FONT_NAME_PATHS[id], category })),
  ];
  const uploaded = rows
    .filter((row) => isUploadedFontId(row.id))
    .map((row) => ({ id: row.id, source: "uploaded" as const, name: row.name, namePath: { d: row.namePath!, viewBox: row.nameViewBox! }, category: row.category as CardFontCategory }));
  return [...shipped, ...uploaded]
    .map((font, index) => {
      const row = settings.get(font.id);
      return {
        ...font,
        category: (row?.category as CardFontCategory | undefined) ?? font.category,
        enabled: font.id === DEFAULT_CARD_FONT || (row?.enabled ?? true),
        // Without a saved order, the order above (uploads last).
        position: row?.position || (index + 1) * 10,
        sourceNote: row?.sourceNote ?? null,
      };
    })
    .sort((a, b) => CARD_FONT_CATEGORIES.indexOf(a.category) - CARD_FONT_CATEGORIES.indexOf(b.category) || a.position - b.position);
}

/** Whether a new card may be written in `id`. */
export function isSelectableFont(id: string, rows: readonly FontSettingsRow[]): boolean {
  return fontCatalog(rows).some((font) => font.id === id && font.enabled);
}

/** The settings to save when a font moves one step inside its category. */
export function movedFonts(catalog: readonly CatalogFont[], id: string, direction: -1 | 1): CatalogFont[] {
  const font = catalog.find((item) => item.id === id);
  if (!font) return [];
  const group = catalog.filter((item) => item.category === font.category);
  const from = group.indexOf(font);
  const to = from + direction;
  if (to < 0 || to >= group.length) return [];
  [group[from], group[to]] = [group[to], group[from]];
  return group.map((item, index) => ({ ...item, position: (index + 1) * 10 }));
}
