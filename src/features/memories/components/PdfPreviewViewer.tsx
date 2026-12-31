"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { pdfBackgrounds } from "../config/pdfBackgrounds";
import { PdfPagePreview } from "./PdfPagePreview";
import type { PdfPreview } from "./usePdfPreview";

const SWIPE_PX = 40;

/**
 * The full-screen preview of one design: swipe, arrow keys or buttons move
 * between designs; `actions` are the download controls under it. While the PDF
 * is locked it carries a small "Preview" mark. Closing is the caller's
 * (`onClose`), so the back gesture and the button end up in the same place.
 */
export function PdfPreviewViewer({
  preview,
  backgroundId,
  locked,
  actions,
  onChange,
  onClose,
}: {
  preview: PdfPreview;
  backgroundId: string;
  locked: boolean;
  actions: ReactNode;
  onChange: (id: string) => void;
  onClose: () => void;
}) {
  const { dictionary } = useLocale();
  const t = dictionary.memory;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const swipeFrom = useRef<number | null>(null);
  const index = Math.max(0, pdfBackgrounds.findIndex((background) => background.id === backgroundId));
  const design = pdfBackgrounds[index];
  const step = (by: number) => onChange(pdfBackgrounds[(index + by + pdfBackgrounds.length) % pdfBackgrounds.length].id);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function handlePointerUp(event: PointerEvent) {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    // Zoomed in, a finger moving sideways is looking around, not turning the page.
    if (from === null || (window.visualViewport?.scale ?? 1) > 1.01) return;
    const moved = event.clientX - from;
    if (Math.abs(moved) >= SWIPE_PX) step(moved < 0 ? 1 : -1);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={design.name}
      // Escape and Android's back both arrive here. Events stay inside: the window behind closes on its own.
      onCancel={(event) => {
        event.stopPropagation();
        if (event.target !== dialogRef.current) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") step(-1);
        if (event.key === "ArrowRight") step(1);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-navy p-0 text-surface"
    >
      <div className="flex h-full flex-col gap-2 pb-[max(0.75rem,var(--safe-bottom))] pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] pt-[max(0.75rem,var(--safe-top))]">
        <div className="flex items-center justify-between gap-3">
          <p aria-live="polite" className="min-w-0 text-sm font-medium">
            {design.name} <span className="tabular-nums opacity-70">{index + 1}/{pdfBackgrounds.length}</span>
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t.closeButton}
          </Button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center gap-3">
          <button type="button" onClick={() => step(-1)} aria-label={t.pdfPreviewPrevious} className="hidden h-11 w-11 shrink-0 rounded-full bg-surface text-xl text-navy sm:block">
            ‹
          </button>
          {/* The largest 2:3 page the space holds. */}
          <div className="flex h-full min-h-0 min-w-0 flex-1 items-center justify-center [container-type:size] sm:max-w-3xl">
            <div
              className="relative w-[min(100cqw,calc(100cqh*2/3))] touch-pinch-zoom"
              onPointerDown={(event) => (swipeFrom.current = event.clientX)}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => (swipeFrom.current = null)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <PdfPagePreview key={design.id} preview={preview} design={design} backgroundSrc={design.preview} />
              {locked && (
                <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-navy/55 px-2 py-0.5 text-xs font-semibold uppercase tracking-widest text-surface/90">
                  {t.pdfPreviewWatermark}
                </span>
              )}
            </div>
          </div>
          <button type="button" onClick={() => step(1)} aria-label={t.pdfPreviewNext} className="hidden h-11 w-11 shrink-0 rounded-full bg-surface text-xl text-navy sm:block">
            ›
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-lg bg-surface p-3 text-center text-navy">{actions}</div>
      </div>
    </dialog>
  );
}
