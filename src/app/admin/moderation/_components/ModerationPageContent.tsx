"use client";

import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { ModerationQueue } from "@/features/messages/components/ModerationQueue";
import type { DeletedCardTrace } from "@/features/messages/traces";
import type { Message } from "@/features/messages/types";
import { useLocale } from "@/i18n/LocaleProvider";

interface ModerationPageContentProps {
  authorized: boolean;
  pending: Message[];
  approved: Message[];
  archived: Message[];
  rejected: Message[];
  /** EPIC: Published Note Edit + Re-approval — approved messages carrying a pending content revision (see ModerationQueue). */
  pendingRevisions: Message[];
  /** EPIC 014: moderatedBy user id -> display name (or email fallback), resolved server-side. */
  moderatorNameById: Record<string, string>;
  deletedTraces: DeletedCardTrace[];
}

export function ModerationPageContent({
  authorized,
  pending,
  approved,
  archived,
  rejected,
  pendingRevisions,
  moderatorNameById,
  deletedTraces,
}: ModerationPageContentProps) {
  const { dictionary, locale } = useLocale();

  if (!authorized) {
    return (
      <div className="flex min-h-page-panel items-center justify-center py-16">
        <PageContainer className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
          <h1 className="font-display text-2xl font-medium text-navy">
            {dictionary.moderation.unauthorizedTitle}
          </h1>
          <p className="text-ink-soft">{dictionary.moderation.unauthorizedBody}</p>
        </PageContainer>
      </div>
    );
  }

  return (
    <PageContainer className="py-16">
      {/* EPIC: Yönetim Panelinde Statü Grupları — no narrow max-w-3xl
          column here anymore: horizontal card rows need real desktop
          width to show more than one card per row (see ModerationQueue). */}
      <div className="mx-auto flex max-w-3xl flex-col gap-2 pb-8">
        <h1 className="font-display text-3xl font-medium text-navy sm:text-4xl">
          {dictionary.moderation.title}
        </h1>
        <p className="text-ink-soft">{dictionary.moderation.subtitle}</p>
      </div>
      <ModerationQueue
        pending={pending}
        approved={approved}
        archived={archived}
        rejected={rejected}
        pendingRevisions={pendingRevisions}
        moderatorNameById={moderatorNameById}
      />
      {deletedTraces.length > 0 && (
        <section className="mx-auto mt-10 flex max-w-3xl flex-col gap-2 border-t border-border pt-6">
          <h2 className="font-display text-lg font-medium text-navy">{dictionary.moderation.deletedByUserHeading}</h2>
          <p className="text-xs text-ink-soft">{dictionary.moderation.deletedByUserNote}</p>
          <ul className="flex flex-col gap-2 text-sm text-ink-soft">
            {deletedTraces.map((trace) => (
              <li key={trace.messageId} className="rounded-lg border border-border bg-surface p-3">
                <span className="font-medium text-navy">
                  {trace.reported ? dictionary.moderation.deletedReportedLabel : dictionary.moderation.deletedModeratedLabel}
                </span>
                {" · "}
                {
                  {
                    pending: dictionary.moderation.statusPending,
                    approved: dictionary.moderation.statusApproved,
                    rejected: dictionary.moderation.statusRejected,
                    archived: dictionary.moderation.statusArchived,
                  }[trace.statusBefore]
                }
                {" · "}
                {new Date(trace.deletedAt).toLocaleDateString(locale, { timeZone: "Europe/Istanbul" })}
                {" · "}
                <Link href={`/admin/users?highlight=${encodeURIComponent(trace.userId)}`} className="font-medium text-orange-ink hover:underline">
                  {trace.userName ?? trace.userEmail}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageContainer>
  );
}
