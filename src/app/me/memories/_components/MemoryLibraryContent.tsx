"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { SignInOptions } from "@/components/auth/SignInOptions";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { PdfDownloadButton } from "@/features/memories/components/PdfDownloadButton";
import { PersonalPdfAccess } from "@/features/memories/components/PersonalPdfAccess";
import { Note } from "@/features/notes/components/Note";
import type { MemoryLibraryItem } from "@/features/profile/types";
import { useLocale } from "@/i18n/LocaleProvider";
import type { Dictionary } from "@/i18n/translations";

interface MemoryLibraryContentProps {
  isSignedIn: boolean;
  items: MemoryLibraryItem[];
  /** The signed-in user's token wallet balance, read server-side. */
  tokenBalance: number;
}

function outputLabel(dictionary: Dictionary, type: MemoryLibraryItem["outputType"]): string {
  return {
    personal_pdf: dictionary.memory.outputPersonalPdf,
    digital_frame: dictionary.memory.outputDigitalFrame,
    physical_gift: dictionary.memory.outputPhysicalGift,
  }[type];
}

function digitalStatusLabel(dictionary: Dictionary, status: MemoryLibraryItem["digitalStatus"]): string {
  return {
    not_applicable: dictionary.memoryLibrary.digitalNoProduct,
    waiting: dictionary.memoryLibrary.digitalWaiting,
    granted: dictionary.memoryLibrary.digitalGranted,
  }[status];
}

/** Same 8-state enum as the admin orders dashboard — reused as plain text labels here rather than importing an admin-directory component into a user-facing page. */
function physicalStatusLabel(dictionary: Dictionary, status: string): string {
  const labels: Record<string, string> = {
    pending: dictionary.adminOrders.statusPending,
    awaiting_dilekkutum_order: dictionary.adminOrders.statusAwaitingDilekkutum,
    matched: dictionary.adminOrders.statusMatched,
    in_production: dictionary.adminOrders.statusInProduction,
    packaged: dictionary.adminOrders.statusPackaged,
    shipped: dictionary.adminOrders.statusShipped,
    completed: dictionary.adminOrders.statusCompleted,
    cancelled: dictionary.adminOrders.statusCancelled,
  };
  return labels[status] ?? status;
}

const subscribeToNothing = () => () => {};

/**
 * `false` on the server and during hydration, `true` afterwards. The project
 * date is formatted with the browser's own locale/timezone, which the server
 * can't know — rendering it before hydration made the server and client text
 * differ (React #418).
 */
function useHasHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false
  );
}

export function MemoryLibraryContent({ isSignedIn, items, tokenBalance }: MemoryLibraryContentProps) {
  const { dictionary } = useLocale();
  const hasHydrated = useHasHydrated();
  const [balance, setBalance] = useState(tokenBalance);
  const [unlockedIds, setUnlockedIds] = useState<ReadonlySet<string>>(
    () => new Set(items.filter((item) => item.pdfUnlocked).map((item) => item.projectId))
  );

  function handleUnlocked(projectId: string, nextBalance: number) {
    setUnlockedIds((previous) => new Set(previous).add(projectId));
    setBalance(nextBalance);
  }

  if (!isSignedIn) {
    return (
      <div className="flex min-h-page-panel items-center justify-center py-16">
        <PageContainer className="mx-auto flex max-w-md flex-col items-center gap-6 text-center">
          <h1 className="font-display text-2xl font-medium text-navy">{dictionary.memoryLibrary.pageTitle}</h1>
          <SignInOptions redirectTo="/me/memories" />
        </PageContainer>
      </div>
    );
  }

  return (
    <PageContainer className="mx-auto flex max-w-2xl flex-col gap-8 py-16">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="font-display text-2xl font-medium text-navy">{dictionary.memoryLibrary.pageTitle}</h1>
        <p className="text-sm text-ink-soft">{dictionary.memoryLibrary.subtitle}</p>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-ink-soft">{dictionary.memoryLibrary.emptyMessage}</p>
          <Link href="/me/archive" className="text-sm font-medium text-ink-soft hover:text-navy">
            {dictionary.profile.archiveLinkLabel}
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <li key={item.projectId} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center">
              <div className="flex justify-center sm:shrink-0">
                {item.noteContent && item.noteTemplateId ? (
                  <Note
                    variant="static"
                    note={{
                      id: item.projectId,
                      content: item.noteContent,
                      authorName: "",
                      authorImage: null,
                      templateId: item.noteTemplateId,
                      fontFamily: item.noteFontFamily ?? undefined,
                      textAlign: item.noteTextAlign ?? undefined,
                      size: "sm",
                      rotation: 0,
                      position: { top: "0%", left: "0%" },
                      language: item.noteLanguage ?? "en",
                    }}
                  />
                ) : (
                  <p className="text-xs text-ink-soft">{dictionary.memory.notEligibleBody}</p>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="border-border bg-canvas normal-case text-ink-soft">
                    {outputLabel(dictionary, item.outputType)}
                  </Badge>
                  {item.frameName && (
                    <span className="text-xs text-ink-soft">
                      {dictionary.memory.frameLabel}: {item.frameName}
                    </span>
                  )}
                  {item.outputType === "digital_frame" && (
                    <Badge
                      className={
                        item.digitalStatus === "granted"
                          ? "border-navy/20 bg-navy/5 normal-case text-navy"
                          : "border-orange/30 bg-orange-tint/60 normal-case text-orange-ink"
                      }
                    >
                      {digitalStatusLabel(dictionary, item.digitalStatus)}
                    </Badge>
                  )}
                  {item.physicalOrder && (
                    <Badge className="border-border bg-canvas normal-case text-ink-soft">
                      {physicalStatusLabel(dictionary, item.physicalOrder.status)}
                    </Badge>
                  )}
                </div>
                <span className="text-xs text-ink-soft">
                  {hasHydrated ? new Date(item.createdAt).toLocaleDateString() : "\u00a0"}
                </span>
                {item.physicalOrder && (
                  <span className="font-mono text-xs text-ink-soft">{item.physicalOrder.orderNumber}</span>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {/* /memory/[messageId] only opens a currently public thought — an archived source would land on its "not available" panel. */}
                  {item.sourceAvailable && item.messageId && (
                    <Link href={`/memory/${item.messageId}`} className="text-xs font-medium text-ink-soft hover:text-navy">
                      {dictionary.memoryLibrary.viewProjectAction}
                    </Link>
                  )}
                  {item.digitalStatus === "granted" && (
                    <>
                      {/* nativeLink: plain <a>, so Next never prefetches or client-fetches the PDF route. */}
                      <Button
                        href={`/api/memories/${item.projectId}/download?disposition=inline`}
                        nativeLink
                        target="_blank"
                        rel="noopener noreferrer"
                        variant="ghost"
                        size="sm"
                      >
                        {dictionary.adminOrders.viewPdfButton}
                      </Button>
                      <PdfDownloadButton projectId={item.projectId} />
                      <PdfDownloadButton format="png" projectId={item.projectId} />
                    </>
                  )}
                </div>
                {item.outputType === "personal_pdf" && (
                  <PersonalPdfAccess
                    projectId={item.projectId}
                    unlocked={unlockedIds.has(item.projectId)}
                    balance={balance}
                    sourceAvailable={item.sourceAvailable}
                    onUnlocked={handleUnlocked}
                    onBalanceChange={setBalance}
                    className="items-start"
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
