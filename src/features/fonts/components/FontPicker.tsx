"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { cn } from "@/lib/cn";
import type { FontChoice } from "../server/choices";
import { CARD_FONT_CATEGORIES, type CardFontCategory } from "../types";
import { FontName } from "./FontName";

export const FONT_CATEGORY_LABELS = {
  hand: "fontCategoryHand",
  elegant: "fontCategoryElegant",
  modern: "fontCategoryModern",
  decorative: "fontCategoryDecorative",
} as const satisfies Record<CardFontCategory, string>;

/** One row of names per category; a row scrolls sideways on a narrow screen and wraps on a wide one. */
export function FontPicker({ fonts, value, onChange }: { fonts: readonly FontChoice[]; value: string; onChange: (id: string) => void }) {
  const { dictionary } = useLocale();
  return (
    <div role="radiogroup" aria-label={dictionary.write.fontFamilyLabel} className="flex min-w-0 flex-col gap-2">
      {CARD_FONT_CATEGORIES.map((category) => {
        const group = fonts.filter((font) => font.category === category);
        if (!group.length) return null;
        return (
          <div key={category} className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-ink-soft">{dictionary.write[FONT_CATEGORY_LABELS[category]]}</span>
            <div className="flex gap-2 overflow-x-auto p-0.5 lg:flex-wrap">
              {group.map((font) => {
                const selected = value === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-font={font.id}
                    onClick={() => onChange(font.id)}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-pill border px-4 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange",
                      selected ? "border-navy bg-navy text-white" : "border-border bg-surface text-ink-soft hover:border-navy/40 hover:text-navy"
                    )}
                  >
                    <FontName font={font} dictionary={dictionary} />
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
