"use client";

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import {
  breakLine,
  MAX_CARD_LINES,
  mergeOverflowLines,
  pasteLines,
  toFreeDraft,
  toLineBoxes,
  toLineByLineDraft,
  type LineAlign,
  type LineEdit,
} from "@/features/notes/lib/lineText";
import { useLocale } from "@/i18n/LocaleProvider";
import { cn } from "@/lib/cn";

interface CardTextInputProps {
  id: string;
  /** Visible heading; without one, `ariaLabel` names the field. */
  label?: string;
  ariaLabel?: string;
  /** The free text, or — line by line — the six line boxes joined by "\n". */
  value: string;
  onValueChange: (value: string) => void;
  lineByLine: boolean;
  onLineByLineChange: (lineByLine: boolean) => void;
  /** The card's limit; line by line, all boxes together. */
  maxLength: number;
  rows: number;
  placeholder?: string;
  className: string;
  /** Line by line: each box's own alignment; a missing entry follows the card. */
  lineAligns: (LineAlign | undefined)[];
  onLineAlignsChange: (aligns: (LineAlign | undefined)[]) => void;
  /** What a line without its own alignment shows: the card's alignment. */
  cardAlign: LineAlign;
  /** False on a card that is always centred (the football disc). */
  alignable: boolean;
}

const LINE_ALIGNS: { value: LineAlign; labelKey: "textAlignLeftLabel" | "textAlignCenterLabel" | "textAlignRightLabel"; path: string }[] = [
  { value: "left", labelKey: "textAlignLeftLabel", path: "M2 4h12M2 8h7M2 12h10" },
  { value: "center", labelKey: "textAlignCenterLabel", path: "M2 4h12M4.5 8h7M3 12h10" },
  { value: "right", labelKey: "textAlignRightLabel", path: "M2 4h12M7 8h7M4 12h10" },
];

/**
 * A card's text field, shared by the writing form and the edit dialog: the
 * "write line by line" choice, then either one textarea (Enter breaks the
 * line, at most six) or six one-line boxes (notes/lib/lineText.ts).
 */
export function CardTextInput({ id, label, ariaLabel, value, onValueChange, lineByLine, onLineByLineChange, maxLength, rows, placeholder, className, lineAligns, onLineAlignsChange, cardAlign, alignable }: CardTextInputProps) {
  const { dictionary } = useLocale();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const caret = useRef<{ index: number; caret: number } | null>(null);
  const lines = toLineBoxes(value);
  const total = lines.reduce((sum, line) => sum + [...line].length, 0);

  // After Enter or a paste, the caret goes where the edit left it.
  useEffect(() => {
    const target = caret.current;
    if (!target) return;
    caret.current = null;
    const box = boxes.current[target.index];
    box?.focus();
    box?.setSelectionRange(target.caret, target.caret);
  });

  function apply(edit: LineEdit) {
    caret.current = { index: edit.index, caret: edit.caret };
    onLineAlignsChange(edit.aligns);
    const next = edit.lines.join("\n");
    if (next !== value) onValueChange(next);
    else boxes.current[edit.index]?.focus();
  }

  function handleLineKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    apply(breakLine(lines, index, selectionStart ?? lines[index].length, selectionEnd ?? lines[index].length, lineAligns));
  }

  function handleLinePaste(event: ClipboardEvent<HTMLInputElement>, index: number) {
    const text = event.clipboardData.getData("text/plain");
    if (!/[\r\n\u2028\u2029]/.test(text)) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    apply(pasteLines(lines, index, selectionStart ?? lines[index].length, selectionEnd ?? lines[index].length, text, maxLength, lineAligns));
  }

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label htmlFor={lineByLine ? `${id}-line-1` : id} className="text-sm font-medium text-navy">
          {label}
        </label>
      )}
      <label className="flex w-fit cursor-pointer items-center gap-2 py-1 text-sm text-ink">
        <input
          type="checkbox"
          checked={lineByLine}
          onChange={(event) => {
            const next = event.target.checked;
            const draft = next ? toLineByLineDraft(value) : toFreeDraft(value);
            if (draft !== value) onValueChange(draft);
            // The lines are re-made, so none keeps an alignment of its own.
            onLineAlignsChange([]);
            onLineByLineChange(next);
          }}
          className="h-4 w-4 shrink-0 cursor-pointer accent-orange focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"
        />
        {dictionary.write.lineByLineLabel}
      </label>
      {lineByLine ? (
        <div className="flex flex-col gap-2">
          {lines.map((line, index) => {
            const name = dictionary.write.lineLabel.replace("{n}", String(index + 1));
            const shown = lineAligns[index] ?? cardAlign;
            return (
              <div key={index} className="flex items-center gap-1.5">
                <input
                  ref={(element) => {
                    boxes.current[index] = element;
                  }}
                  id={`${id}-line-${index + 1}`}
                  type="text"
                  value={line}
                  aria-label={name}
                  placeholder={name}
                  enterKeyHint={index < MAX_CARD_LINES - 1 ? "next" : "done"}
                  // What the other lines leave of the card's limit.
                  maxLength={Math.max(0, maxLength - (total - [...line].length))}
                  onChange={(event) => onValueChange(lines.map((current, i) => (i === index ? event.target.value : current)).join("\n"))}
                  onKeyDown={(event) => handleLineKeyDown(event, index)}
                  onPaste={(event) => handleLinePaste(event, index)}
                  // 16px: anything smaller makes Mobile Safari zoom the page on focus.
                  className={`${className} min-w-0 flex-1 !py-2.5 !text-base`}
                />
                {alignable && (
                  <div role="group" aria-label={`${name}: ${dictionary.write.textAlignLabel}`} className="flex shrink-0 overflow-hidden rounded-md border border-border bg-surface">
                    {LINE_ALIGNS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={`${name}: ${dictionary.write[option.labelKey]}`}
                        aria-pressed={shown === option.value}
                        title={dictionary.write[option.labelKey]}
                        onClick={() => onLineAlignsChange(Array.from({ length: MAX_CARD_LINES }, (_, i) => (i === index ? option.value : lineAligns[i])))}
                        className={cn(
                          "flex h-10 w-8 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange",
                          shown === option.value ? "bg-navy text-white" : "text-ink-soft hover:text-navy"
                        )}
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth={1.6} strokeLinecap="round">
                          <path d={option.path} />
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <textarea
          id={id}
          aria-label={label ? undefined : ariaLabel}
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            const split = next.split("\n");
            // At most six lines: a paste that adds more joins the last one. Text that already had more is left alone.
            const grew = split.length > Math.max(MAX_CARD_LINES, value.split("\n").length);
            onValueChange(grew ? mergeOverflowLines(split).join("\n") : next);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            const { selectionStart, selectionEnd } = event.currentTarget;
            const after = value.slice(0, selectionStart) + "\n" + value.slice(selectionEnd);
            if (after.split("\n").length > MAX_CARD_LINES) event.preventDefault();
          }}
          placeholder={placeholder}
          rows={rows}
          // The browser blocks typing or pasting past the card's limit.
          maxLength={maxLength}
          className={className}
        />
      )}
    </div>
  );
}
