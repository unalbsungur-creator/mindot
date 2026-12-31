"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { cn } from "@/lib/cn";
import { pdfBackgrounds } from "../config/pdfBackgrounds";
import { PdfBackgroundThumbnail } from "./PdfBackgroundThumbnail";
import type { PdfPreview } from "./usePdfPreview";

/**
 * Picks the personal PDF's background design (config/pdfBackgrounds.ts).
 * Purely a choice of artwork: free, stored nowhere, and only passed to the
 * download route as `?background=` — it never touches the Token unlock.
 * Each tile shows the writer's own card on the design (PdfBackgroundThumbnail);
 * pressing one selects it and asks for the large preview (`onOpen`).
 */
export function PdfBackgroundPicker({
  value,
  onChange,
  onOpen,
  preview,
  className,
  wide = false,
}: {
  value: string;
  onChange: (id: string) => void;
  /** Called on a press while there is a preview to show. */
  onOpen?: (id: string) => void;
  /** See `usePdfPreview`. */
  preview: PdfPreview | null | undefined;
  className?: string;
  /** Use the whole width of the column: 4 designs a row on tablets, 6 on desktop. For a page whose column is wide enough for that. */
  wide?: boolean;
}) {
  const { dictionary } = useLocale();
  const t = dictionary.memory;
  return (
    <fieldset className={cn("flex w-full min-w-0 flex-col gap-2", !wide && "max-w-sm", className)}>
      <legend className="text-sm font-medium text-navy">{t.pdfBackgroundHeading}</legend>
      {/* Equal rows: a name that wraps to two lines must not leave one row of tiles taller than the others. */}
      <div
        role="radiogroup"
        aria-label={t.pdfBackgroundHeading}
        className={cn("grid auto-rows-fr grid-cols-3 gap-2", wide && "sm:grid-cols-4 lg:grid-cols-6")}
      >
        {pdfBackgrounds.map((background) => {
          const selected = background.id === value;
          return (
            <button
              key={background.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                onChange(background.id);
                if (preview) onOpen?.(background.id);
              }}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange",
                selected ? "border-navy bg-navy/5 ring-2 ring-navy" : "border-border bg-surface hover:border-navy/40"
              )}
            >
              <span className="relative block w-full">
                <PdfBackgroundThumbnail background={background} preview={preview} />
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-navy text-[11px] font-bold leading-none text-surface shadow-card"
                  >
                    ✓
                  </span>
                )}
              </span>
              <span className={cn("text-center text-xs leading-tight", selected ? "font-semibold text-navy" : "text-ink-soft")}>
                {background.name}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-ink-soft">{t.pdfBackgroundHint}</p>
    </fieldset>
  );
}
