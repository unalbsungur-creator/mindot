"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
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
import { PdfPreviewViewer } from "./PdfPreviewViewer";
import { usePdfPreview } from "./usePdfPreview";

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
 * only travels to the download route as `?background=`. It shows the card on
 * every design, and a press opens the large preview — both free, both drawn
 * in the browser. The download buttons under the large preview are these same
 * controls: locked, they lead to the same unlock.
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
  const preview = usePdfPreview(projectId);
  const [viewing, setViewing] = useState(false);
  /** Pressed a download button under the large preview with no Token to pay with. */
  const [showNeed, setShowNeed] = useState(false);
  const picker = (
    <PdfBackgroundPicker value={backgroundId} onChange={setBackgroundId} onOpen={openViewer} preview={preview} wide={widePicker} />
  );

  // The back gesture closes the large preview: opening it adds a history entry, closing goes back over it.
  useEffect(() => {
    if (!viewing) return;
    const close = () => setViewing(false);
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, [viewing]);

  function openViewer() {
    window.history.pushState({ pdfPreview: true }, "");
    setShowNeed(false);
    setViewing(true);
  }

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

  const zeroBalance = (
    <>
      <p className="max-w-xs text-sm text-orange-ink">{t.pdfUnlockRequired}</p>
      {/* Zero balance only: the one way to get Tokens is /tokens (an "insufficient-tokens" refusal lands here too, via onBalanceChange(0)). */}
      <Link href="/tokens" className="self-start text-xs font-medium text-orange-ink hover:underline">
        {t.pdfBuyTokensAction}
      </Link>
    </>
  );
  const errorMessage = error && <p className="text-sm text-red-600">{unlockErrorMessage(dictionary)[error]}</p>;
  // Keyed by design: a file already prepared (iPhone's "Save PDF" step) belongs to the previous design.
  const downloads = (
    <>
      <PdfDownloadButton key={backgroundId} projectId={projectId} backgroundId={backgroundId} />
      <PdfDownloadButton key={`jpg-${backgroundId}`} format="jpg" projectId={projectId} backgroundId={backgroundId} />
    </>
  );
  const askToUnlock = () => (balance >= 1 ? setConfirmOpen(true) : setShowNeed(true));
  const viewer = viewing && preview && (
    <PdfPreviewViewer
      preview={preview}
      backgroundId={backgroundId}
      locked={!unlocked}
      onChange={setBackgroundId}
      onClose={() => window.history.back()}
      actions={
        unlocked ? (
          <div className="flex flex-wrap items-start justify-center gap-2">{downloads}</div>
        ) : (
          <>
            <p className="text-xs font-medium text-ink-soft">{t.pdfPriceNote}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" size="sm" onClick={askToUnlock} disabled={isPending}>
                {dictionary.adminOrders.downloadPdfButton}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={askToUnlock} disabled={isPending}>
                {t.downloadImageButton}
              </Button>
            </div>
            {showNeed && balance < 1 && zeroBalance}
            {errorMessage}
          </>
        )
      }
    />
  );

  if (!sourceAvailable) {
    return <p className={cn("max-w-xs text-sm text-ink-soft", className)}>{t.notEligibleTitle}</p>;
  }

  // The large preview sits at the same place in both states, so unlocking from
  // inside it keeps it open instead of closing and reopening it.
  return (
    <>
      {unlocked ? (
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
            {downloads}
          </div>
          <p className="text-xs text-ink-soft">{balanceLabel}</p>
        </div>
      ) : (
        <div className={cn("flex flex-col gap-2", className)}>
          {picker}
          <p className="text-xs font-medium text-ink-soft">{t.pdfPriceNote}</p>
          {balance >= 1 ? (
            <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={isPending}>
              {isPending ? t.pdfUnlocking : t.pdfUnlockButton}
            </Button>
          ) : (
            zeroBalance
          )}
          <p className="text-xs text-ink-soft">{balanceLabel}</p>
          {errorMessage}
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
      )}
      {viewer}
    </>
  );
}
