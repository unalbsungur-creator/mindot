import type { Dictionary } from "@/i18n/translations";

/**
 * MB-01: the signature line of a quote card, shared by the DOM card
 * (`CardByline`), the share image and the PDF (`MemoryNoteCard`), so all
 * of them word it the same way. A quote names only whose words they are —
 * who shared it is stored, but shown on no card.
 *
 * `authorLine`: "— {quote author}", or "— {Unknown}" in the given language
 * for `null`. `null` for an empty string: a quote whose author the writer
 * hasn't entered yet (the write preview) shows no author line at all.
 */
export interface QuoteBylineLines {
  authorLine: string | null;
}

export function quoteBylineLines(
  quoteAuthor: string | null | undefined,
  t: Pick<Dictionary["quote"], "unknownAuthor">
): QuoteBylineLines {
  return { authorLine: quoteAuthor === "" ? null : `— ${quoteAuthor?.trim() || t.unknownAuthor}` };
}
