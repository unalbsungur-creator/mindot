"use client";

import { useId, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { cn } from "@/lib/cn";
import { CARD_COLORS, CARD_FORMATS } from "../config/mindotCards";
import type { CardColorKey, CardFormat } from "../types";

/**
 * The MINDOT card's color and format. Native radios, so arrows and screen
 * readers work as everywhere else; a swatch's name shows under the row while
 * it is hovered or focused, else the chosen one.
 */
export function MindotCardControls({
  color,
  format,
  onChange,
}: {
  color: CardColorKey;
  format: CardFormat;
  onChange: (color: CardColorKey, format: CardFormat) => void;
}) {
  const { dictionary } = useLocale();
  const t = dictionary.write;
  const id = useId();
  const [hovered, setHovered] = useState<CardColorKey | null>(null);
  const formatLabels: Record<CardFormat, string> = { square: t.cardFormatSquare, portrait: t.cardFormatPortrait };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="text-sm font-medium text-navy">
          {t.cardColorLabel}: <span className="font-normal text-ink-soft" aria-hidden="true">{t.cardColorNames[hovered ?? color]}</span>
        </legend>
        <div className="flex flex-wrap gap-1" onPointerLeave={() => setHovered(null)}>
          {CARD_COLORS.map((option) => (
            <label key={option.key} title={t.cardColorNames[option.key]} className="shrink-0 cursor-pointer p-1" onPointerEnter={() => setHovered(option.key)}>
              <input
                type="radio"
                name={`${id}-color`}
                value={option.key}
                checked={color === option.key}
                onChange={() => {
                  setHovered(null);
                  onChange(option.key, format);
                }}
                aria-label={t.cardColorNames[option.key]}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="block h-8 w-8 rounded-full border border-navy/20 ring-offset-2 ring-offset-surface peer-checked:ring-2 peer-checked:ring-navy peer-focus-visible:ring-2 peer-focus-visible:ring-orange"
                style={{ backgroundColor: option.background }}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="text-sm font-medium text-navy">{t.cardFormatLabel}</legend>
        <div className="flex gap-2 p-0.5">
          {CARD_FORMATS.map((option) => (
            <label key={option} className="shrink-0">
              <input type="radio" name={`${id}-format`} value={option} checked={format === option} onChange={() => onChange(color, option)} className="peer sr-only" />
              <span
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-pill border px-4 py-1.5 text-sm transition-colors",
                  "border-border bg-surface text-ink-soft hover:border-navy/40 hover:text-navy",
                  "peer-checked:border-navy peer-checked:bg-navy peer-checked:text-white peer-checked:hover:text-white",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-orange"
                )}
              >
                <span aria-hidden="true" className={cn("block w-3 rounded-[2px] border border-current", option === "square" ? "h-3" : "h-[0.9375rem]")} />
                {formatLabels[option]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
