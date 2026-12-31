"use client";

import { defaultLocale } from "@/i18n/config";
import { useOptionalLocale } from "@/i18n/LocaleProvider";
import { getDictionary } from "@/i18n/translations";
import { cn } from "@/lib/cn";
import { BYLINE_GAP, BYLINE_LINE_HEIGHT, cardCqw, fitBylineLine } from "../lib/cardText";
import { displayAuthorName } from "../lib/authorName";
import { quoteBylineLines } from "../lib/quoteByline";

/**
 * A card's signature in the DOM — "— {name}", or on a quote "— {author}"
 * only — laid out by the shared card-text rule (lib/cardText.ts): one line,
 * at the card's fixed
 * signature size, shrunk to 80% and then cut with "…" if it still doesn't
 * fit `maxWidth`. Sizes are `cqw` of the card, like the message.
 *
 * Client-side for the viewer's interface language (the stored "anonymous"
 * placeholder and the quote wording); outside the provider it falls back to
 * the default locale rather than throwing — `Note` renders in server and
 * client trees alike.
 */
export function CardByline({
  authorName,
  isQuote,
  quoteAuthor,
  px,
  maxWidth,
  withGap = true,
  className,
  color,
}: {
  authorName: string;
  isQuote: boolean;
  quoteAuthor: string | null;
  /** The signature size, px at the card's baseline width. */
  px: number;
  /** How wide it may run, px at the baseline width. */
  maxWidth: number;
  /** Space above the signature (the fixed-box cards; a growing card's own `gap` already separates it). */
  withGap?: boolean;
  className?: string;
  /** A flat colored card's ink; other cards use the soft ink of the page. */
  color?: string;
}) {
  const context = useOptionalLocale();
  const t = (context?.dictionary ?? getDictionary(defaultLocale)).quote;
  const text = isQuote ? quoteBylineLines(quoteAuthor, t).authorLine : `— ${displayAuthorName(authorName, t.anonymousSharer)}`;
  if (!text) return null;
  const main = fitBylineLine(text, px, maxWidth);
  return (
    <span
      className={cn("flex shrink-0 flex-col text-ink-soft", className)}
      style={{ paddingTop: withGap ? cardCqw(px * BYLINE_GAP) : undefined, lineHeight: BYLINE_LINE_HEIGHT, color }}
    >
      <span className="block overflow-hidden whitespace-nowrap" style={{ fontSize: cardCqw(main.px) }}>
        {main.text}
      </span>
    </span>
  );
}
