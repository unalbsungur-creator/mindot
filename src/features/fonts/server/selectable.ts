import { isSelectableFont } from "../catalog";
import { cardFontRepository } from "./repository";

export async function isFontSelectable(id: string): Promise<boolean> {
  return isSelectableFont(id, await cardFontRepository.list());
}
