"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { openCardPdf } from "../actions";
import { PersonalPdfAccess } from "./PersonalPdfAccess";

interface OpenCard {
  projectId: string;
  unlocked: boolean;
  balance: number;
}

/**
 * The one "Create PDF / Image" button of a public card, used by My Cards and
 * the card's /memory page. Pressing it makes (or reuses) the card's project
 * behind the scenes — there is no separate "save this memory" step — and
 * opens the design picker with the usual unlock and download controls
 * (PersonalPdfAccess). `extra` adds page-specific content under them.
 */
export function CreateCardPdf({ messageId, extra, className }: { messageId: string; extra?: (projectId: string) => ReactNode; className?: string }) {
  const { dictionary } = useLocale();
  const t = dictionary.memory;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<OpenCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function handleOpen() {
    setError(null);
    startTransition(async () => {
      // Asked again on every press: the balance or unlock may have changed since.
      const result = await openCardPdf(messageId).catch(() => null);
      if (!result?.ok || !result.data) {
        setError(result?.error === "message-not-eligible" ? t.notEligibleBody : result?.error === "auth-required" ? dictionary.write.signInRequired : t.createError);
        return;
      }
      setCard(result.data);
      setOpen(true);
    });
  }

  return (
    <div className={className}>
      <Button type="button" size="sm" onClick={handleOpen} disabled={isPending} aria-busy={isPending}>
        {isPending ? t.creating : t.createPdfImageButton}
      </Button>
      {error && (
        <p role="alert" className="pt-1 text-xs text-red-600">
          {error}
        </p>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        onCancel={(event) => {
          // The unlock confirmation is a dialog inside this one; its Escape is its own.
          if (event.target !== dialogRef.current) return;
          event.preventDefault();
          setOpen(false);
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) setOpen(false);
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto rounded-lg border border-border bg-surface p-0 text-left shadow-card backdrop:bg-navy/50 backdrop:backdrop-blur-sm"
      >
        {card && open && (
          <div className="flex flex-col gap-4 p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 id={headingId} className="font-display text-lg font-medium text-navy">
                {t.createPdfImageButton}
              </h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                {t.closeButton}
              </Button>
            </div>
            <PersonalPdfAccess
              projectId={card.projectId}
              unlocked={card.unlocked}
              balance={card.balance}
              // openCardPdf only answers for a currently public card.
              sourceAvailable
              onUnlocked={(_, balance) => setCard((current) => current && { ...current, unlocked: true, balance })}
              onBalanceChange={(balance) => setCard((current) => current && { ...current, balance })}
              className="items-start"
              widePicker
            />
            {extra?.(card.projectId)}
          </div>
        )}
      </dialog>
    </div>
  );
}
