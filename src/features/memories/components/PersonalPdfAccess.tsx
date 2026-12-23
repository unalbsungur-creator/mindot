"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useLocale } from "@/i18n/LocaleProvider";
import type { Dictionary } from "@/i18n/translations";
import { cn } from "@/lib/cn";
import { unlockMemoryPdf, type UnlockMemoryPdfError } from "../actions";
import { DEFAULT_PDF_BACKGROUND_ID } from "../config/pdfBackgrounds";
import { memoryPdfUrl } from "../lib/memoryPdfUrl";
import { PdfBackgroundPicker } from "./PdfBackgroundPicker";
import { PdfDownloadButton } from "./PdfDownloadButton";

interface PersonalPdfAccessProps {
  projectId: string;
  /** Re-derived from memory_pdf_unlocks on every page load — any source (token, legacy_grandfathered, …) counts. */
  unlocked: boolean;
  /** The signed-in user's wallet balance, read server-side. Shared across every panel on the page. */
  balance: number;
  /**
   * Whether the source message is still public (approved, fully placed) —
   * the server-side `getPublicMessageById` result, the same check
   * `generateMemoryPdf` enforces. When false (e.g. the note was archived),
   * no download or Token action is offered; an existing unlock is kept
   * untouched and works again if the note is restored.
   */
  sourceAvailable: boolean;
  onUnlocked: (projectId: string, balance: number) => void;
  onBalanceChange: (balance: number) => void;
  className?: string;
  /** Lay the design picker out across the whole column (see PdfBackgroundPicker). */
  widePicker?: boolean;
}

const unlockErrorMessage = (dictionary: Dictionary): Record<UnlockMemoryPdfError, string> => ({
  "auth-required": dictionary.write.signInRequired,
  "not-found": dictionary.memory.pdfUnlockError,
  forbidden: dictionary.memory.pdfUnlockError,
  "not-eligible": dictionary.memory.pdfUnlockError,
  "message-not-eligible": dictionary.memory.notEligibleBody,
  "insufficient-tokens": dictionary.memory.pdfInsufficientTokens,
  "unlock-conflict": dictionary.memory.pdfUnlockError,
});

/**
 * The one personal_pdf access control — used by /memory/[messageId] and
 * /me/memories. Three states: unlocked → View/Download (re-downloads are
 * free, the download route only reads the unlock); locked with balance ≥ 1
 * → "Unlock with 1 Token" behind a ConfirmDialog, calling the server-side
 * `unlockMemoryPdf`; locked with balance 0 → the explanation plus a link to
 * /tokens (no dead button, no download link). A source note that's no longer public (e.g.
 * archived) overrides all three: no download, no Token action. The UI only reflects state — the server decides
 * ownership, eligibility, and whether a token is actually spent.
 *
 * The background design picker shows in both the locked and unlocked
 * states, so a design can be chosen (free) before the unlock; the choice
 * only travels to the download route as `?background=`.
 */
export function PersonalPdfAccess({
  projectId,
  unlocked,
  balance,
  sourceAvailable,
  onUnlocked,
  onBalanceChange,
  className,
  widePicker = false,
}: PersonalPdfAccessProps) {
  const { dictionary } = useLocale();
  const t = dictionary.memory;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<UnlockMemoryPdfError | null>(null);
  const [isPending, startTransition] = useTransition();
  const [backgroundId, setBackgroundId] = useState(DEFAULT_PDF_BACKGROUND_ID);
  const picker = <PdfBackgroundPicker value={backgroundId} onChange={setBackgroundId} wide={widePicker} />;

  const balanceLabel = t.pdfTokenBalance.replace("{count}", String(balance));

  function handleConfirm() {
    if (isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await unlockMemoryPdf(projectId);
      setConfirmOpen(false);
      if (result.ok && result.data) {
        onUnlocked(projectId, result.data.balance);
        return;
      }
      const code = result.error ?? "unlock-conflict";
      // The server refused because the balance is below 1 — for an
      // integer, non-negative balance that means 0.
      if (code === "insufficient-tokens") onBalanceChange(0);
      setError(code);
    });
  }

  if (!sourceAvailable) {
    return <p className={cn("max-w-xs text-sm text-ink-soft", className)}>{t.notEligibleTitle}</p>;
  }

  if (unlocked) {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        <p className="text-sm text-navy">{t.pdfReady}</p>
        {picker}
        <div className="flex flex-wrap items-start gap-2">
          {/* nativeLink: plain <a>, so Next never prefetches or client-fetches the PDF route. */}
          <Button
            href={memoryPdfUrl(projectId, { backgroundId, inline: true })}
            nativeLink
            target="_blank"
            rel="noopener noreferrer"
            variant="ghost"
            size="sm"
          >
            {dictionary.adminOrders.viewPdfButton}
          </Button>
          {/* Keyed by design: a file already prepared (iPhone's "Save PDF" step) belongs to the previous design. */}
          <PdfDownloadButton key={backgroundId} projectId={projectId} backgroundId={backgroundId} />
          <PdfDownloadButton key={`jpg-${backgroundId}`} format="jpg" projectId={projectId} backgroundId={backgroundId} />
        </div>
        <p className="text-xs text-ink-soft">{balanceLabel}</p>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {picker}
      <p className="text-xs font-medium text-ink-soft">{t.pdfPriceNote}</p>
      {balance >= 1 ? (
        <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={isPending}>
          {isPending ? t.pdfUnlocking : t.pdfUnlockButton}
        </Button>
      ) : (
        <>
          <p className="max-w-xs text-sm text-orange-ink">{t.pdfUnlockRequired}</p>
          {/* Zero balance only: the one way to get Tokens is /tokens (an "insufficient-tokens" refusal lands here too, via onBalanceChange(0)). */}
          <Link href="/tokens" className="self-start text-xs font-medium text-orange-ink hover:underline">
            {t.pdfBuyTokensAction}
          </Link>
        </>
      )}
      <p className="text-xs text-ink-soft">{balanceLabel}</p>
      {error && <p className="text-sm text-red-600">{unlockErrorMessage(dictionary)[error]}</p>}
      <ConfirmDialog
        open={confirmOpen}
        title={t.pdfUnlockConfirmTitle}
        body={t.pdfUnlockConfirmBody}
        cancelLabel={t.pdfUnlockCancel}
        confirmLabel={isPending ? t.pdfUnlocking : t.pdfUnlockConfirmButton}
        confirmDisabled={isPending}
        onConfirm={handleConfirm}
        onCancel={() => {
          if (!isPending) setConfirmOpen(false);
        }}
      />
    </div>
  );
}
