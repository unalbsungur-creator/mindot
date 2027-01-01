import type { BoardTileMessage } from "@/features/board/types";
import { matchBrowserLocale, type Locale } from "@/i18n/config";
import { formatCardDate } from "@/features/notes/lib/cardDate";
import { quoteBylineLines } from "@/features/notes/lib/quoteByline";
import { getDictionary } from "@/i18n/translations";
import type { ShareCardNote } from "../services/shareCardRenderer";

/** Maps the public board contract straight into what the renderer needs — never re-derives author visibility itself. */
export function toShareCardNote(message: BoardTileMessage): ShareCardNote {
  return {
    content: message.content,
    templateId: message.templateId,
    fontFamily: message.fontFamily,
    textAlign: message.textAlign,
    // MB-01: worded in the note's own language, like the slogan — a share card travels with the note.
    quote: message.isQuote
      ? quoteBylineLines(message.quoteAuthor, getDictionary(matchBrowserLocale(message.language)).quote)
      : null,
    authorName: message.author?.displayName ?? null,
    // The writer's "Show the date" choice: off means no output gets a date at all.
    date: message.showDate ? formatCardDate(message.createdAt) : null,
    createdAt: message.showDate ? message.createdAt : null,
  };
}

/** The brand slogan already used on the board (`boardPage.slogan`), in the note's own written language rather than the viewer's — a share card is generated once and travels with the note. */
export function sloganForLanguage(language: string): string {
  return getDictionary(matchBrowserLocale(language)).boardPage.slogan;
}

/** The line under the logo, in three parts: the middle one is drawn in orange. */
export type LogoTagline = readonly [lead: string, highlight: string, tail: string];

/**
 * The logo's own line on a share image, worded for each language but Turkish —
 * the logo file carries the Turkish one. Product wording for these images, not
 * the site's `hero.brandTagline`.
 */
const LOGO_TAGLINES: Record<Exclude<Locale, "tr">, LogoTagline> = {
  en: ["A thought.", "A dot.", "An endless story."],
  de: ["Ein Gedanke.", "Ein Punkt.", "Eine endlose Geschichte."],
  fr: ["Une pensée.", "Un point.", "Une histoire infinie."],
  es: ["Un pensamiento.", "Un punto.", "Una historia infinita."],
};

/** `null` for a Turkish note: its images keep the logo file as it is. */
export function logoTaglineForLanguage(language: string): LogoTagline | null {
  const locale = matchBrowserLocale(language);
  return locale === "tr" ? null : LOGO_TAGLINES[locale];
}
