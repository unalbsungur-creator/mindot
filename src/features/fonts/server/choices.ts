/** The fonts the write screen offers. */
import { fontCatalog, type CatalogFont } from "../catalog";
import { cardFontRepository } from "./repository";

export type FontChoice = Pick<CatalogFont, "id" | "name" | "namePath" | "category">;

const toChoice = ({ id, name, namePath, category }: CatalogFont): FontChoice => ({ id, name, namePath, category });

export async function listFontChoices(): Promise<FontChoice[]> {
  let rows: Awaited<ReturnType<typeof cardFontRepository.list>> = [];
  try {
    rows = await cardFontRepository.list();
  } catch (error) {
    // Writing still works: the shipped fonts, and the server checks the choice again anyway.
    console.error("[fonts] settings unavailable", error instanceof Error ? error.name : "unknown");
  }
  return fontCatalog(rows)
    .filter((font) => font.enabled)
    .map(toChoice);
}
