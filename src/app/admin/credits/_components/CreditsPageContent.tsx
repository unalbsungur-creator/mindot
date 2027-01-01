"use client";

import { PageContainer } from "@/components/layout/PageContainer";
import { ATATURK_CARDS } from "@/features/notes/config/ataturkCards";
import { useLocale } from "@/i18n/LocaleProvider";

/** Where the artwork on the cards comes from and why it may be used. */
export function CreditsPageContent({ authorized }: { authorized: boolean }) {
  const { dictionary } = useLocale();
  const t = dictionary.adminCredits;

  if (!authorized) {
    return (
      <div className="flex min-h-page-panel items-center justify-center py-16">
        <PageContainer className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
          <h1 className="font-display text-2xl font-medium text-navy">{dictionary.moderation.unauthorizedTitle}</h1>
          <p className="text-ink-soft">{dictionary.moderation.unauthorizedBody}</p>
        </PageContainer>
      </div>
    );
  }

  return (
    <PageContainer className="py-16">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <h1 className="font-display text-3xl font-medium text-navy">{t.title}</h1>
        <p className="text-ink-soft">{t.intro}</p>
        <ul className="flex flex-col gap-3">
          {ATATURK_CARDS.map(({ key, source }) => (
            <li key={key} className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 text-sm text-ink-soft">
              <span className="font-medium text-navy">
                {t.cardLabel}: {dictionary.write.templateNames[`ataturk-${key}`]}
              </span>
              <a href={source.page} target="_blank" rel="noreferrer" className="break-all font-medium text-orange-ink hover:underline">
                {t.sourceLabel}: {source.file}
              </a>
              <span>{t.licenseLabel}: {source.license}</span>
              <span>{t.authorLabel}: {source.photographer ?? t.unknown}</span>
              <span>{t.yearLabel}: {source.year}</span>
            </li>
          ))}
        </ul>
      </div>
    </PageContainer>
  );
}
