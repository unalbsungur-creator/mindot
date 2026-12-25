import type { ArchiveMessageState } from "../types";

/** The order the filter offers them; "all" is the absence of `?status=`. */
export const CARD_STATES: readonly ArchiveMessageState[] = ["published", "pending", "hidden", "not_published"];

export function parseCardStateParam(value: unknown): ArchiveMessageState | undefined {
  return CARD_STATES.find((state) => state === value);
}
