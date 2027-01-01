/**
 * Makes the fonts of the cards about to be laid out known to this isolate, and
 * reads their files for Satori — only theirs. Shipped fonts are registered
 * already and read from public/; uploaded ones come from the database and R2.
 */
import { readPublicAsset } from "@/features/sharing/services/publicAsset";
import { getCardFont, registerCardFont } from "../registry";
import { cardFontFamilyName, isUploadedFontId, type CardFontDef } from "../types";
import { cardFontRepository, type CardFontRow } from "./repository";
import { fontStorage } from "./storage";

export function uploadedFontDef(row: CardFontRow): CardFontDef {
  return {
    id: row.id,
    name: row.name!,
    weight: 400,
    advances: row.advances!,
    sizeFactor: row.sizeFactor!,
    lineHeight: row.lineHeight!,
    webUrl: `/api/fonts/${row.id}/web`,
    engineUrl: `/api/fonts/${row.id}/engine`,
  };
}

/** Before laying out or measuring cards written in `ids` (a switched-off font still draws its old cards). */
export async function prepareCardFonts(ids: readonly string[]): Promise<void> {
  const unknown = [...new Set(ids)].filter((id) => isUploadedFontId(id) && !getCardFont(id));
  for (const id of unknown) {
    const row = await cardFontRepository.get(id);
    if (row) registerCardFont(uploadedFontDef(row));
  }
}

export interface CardFontFile {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
}

/** The files Satori needs for `ids`; none for the original eight (they are always loaded). */
export async function loadCardFontFiles(ids: readonly string[]): Promise<CardFontFile[]> {
  await prepareCardFonts(ids);
  const files = await Promise.all(
    [...new Set(ids)].map(async (id): Promise<CardFontFile | null> => {
      const font = getCardFont(id);
      if (!font) return null;
      let data: ArrayBuffer | null;
      if (isUploadedFontId(id)) {
        const row = await cardFontRepository.get(id);
        data = row ? await fontStorage.get(row.engineKey!) : null;
      } else {
        data = await readPublicAsset(font.engineUrl);
      }
      return data ? { name: cardFontFamilyName(id), data, weight: font.weight, style: "normal" } : null;
    })
  );
  return files.filter((file): file is CardFontFile => file !== null);
}
