"use client";

import { useId } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { cn } from "@/lib/cn";
import type { NoteTextAlign } from "@/features/notes/types";

const ALIGN_OPTIONS: { value: Exclude<NoteTextAlign, "auto">; labelKey: "textAlignLeftLabel" | "textAlignCenterLabel" | "textAlignRightLabel" }[] = [
  { value: "left", labelKey: "textAlignLeftLabel" },
  { value: "center", labelKey: "textAlignCenterLabel" },
  { value: "right", labelKey: "textAlignRightLabel" },
];

/**
 * The card's alignment, in the writing and the editing form. Native radios:
 * one Tab stop, arrow keys and screen-reader grouping come from the browser.
 * `value` is what the card draws — "auto" is left on every card, and the
 * football disc (`disabled`) is always centered. `onPick` also fires for the
 * option already chosen: pressing the card's alignment moves every line.
 */
export function TextAlignField({
  value,
  disabled,
  onPick,
  onPressed,
}: {
  value: NoteTextAlign;
  disabled: boolean;
  onPick: (align: Exclude<NoteTextAlign, "auto">) => void;
  onPressed: () => void;
}) {
  const { dictionary } = useLocale();
  const id = useId();
  const hintId = `${id}-football`;
  return (
    <fieldset className="mt-2 flex min-w-0 flex-col gap-2" disabled={disabled} aria-describedby={disabled ? hintId : undefined}>
      <legend className="text-sm font-medium text-navy">{dictionary.write.textAlignLabel}</legend>
      <div className="flex gap-2 p-0.5">
        {ALIGN_OPTIONS.map((option) => (
          <label key={option.value} className="shrink-0">
            <input
              type="radio"
              name={`${id}-align`}
              value={option.value}
              checked={value === option.value}
              onChange={() => onPick(option.value)}
              onClick={onPressed}
              className="peer sr-only"
            />
            <span
              className={cn(
                "block cursor-pointer rounded-pill border px-4 py-1.5 text-sm transition-colors",
                "border-border bg-surface text-ink-soft hover:border-navy/40 hover:text-navy",
                "peer-checked:border-navy peer-checked:bg-navy peer-checked:text-white peer-checked:hover:text-white",
                "peer-focus-visible:ring-2 peer-focus-visible:ring-orange",
                "peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
              )}
            >
              {dictionary.write[option.labelKey]}
            </span>
          </label>
        ))}
      </div>
      {disabled && (
        <p id={hintId} className="text-xs text-ink-soft">
          {dictionary.write.textAlignFootballHint}
        </p>
      )}
    </fieldset>
  );
}
