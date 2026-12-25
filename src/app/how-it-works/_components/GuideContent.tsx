"use client";

import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { formatTryPrice } from "@/features/tokens/lib/shopierPurchaseForm";
import { useLocale } from "@/i18n/LocaleProvider";

const SUPPORT_EMAIL = "destek@mind-ot.com";

/** Turns the support address inside a sentence into a mail link. */
function WithSupportLink({ text }: { text: string }) {
  const [before, after] = text.split(SUPPORT_EMAIL);
  if (after === undefined) return text;
  return (
    <>
      {before}
      <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-navy underline underline-offset-2 hover:text-orange-ink">
        {SUPPORT_EMAIL}
      </a>
      {after}
    </>
  );
}

/** Jumping to a section must not hide its heading under the sticky header. */
const SECTION_OFFSET = "scroll-mt-32 lg:scroll-mt-24";

export function GuideContent({ packages }: { packages: { id: string; tokens: number; priceTry: number }[] }) {
  const { dictionary, locale } = useLocale();
  const t = dictionary.guide;

  return (
    <PageContainer className="mx-auto flex w-full max-w-2xl flex-col gap-10 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-medium text-navy sm:text-4xl">{dictionary.nav.howItWorks}</h1>
        <p className="text-ink-soft">{t.intro}</p>
      </header>

      <nav aria-label={t.tocLabel} className="rounded-lg border border-border bg-surface p-5">
        <h2 className="pb-2 text-sm font-medium text-navy">{t.tocLabel}</h2>
        <ol className="grid list-decimal gap-x-8 pl-5 text-sm text-ink-soft sm:grid-cols-2">
          {[...t.sections, { id: "faq", title: t.faqTitle }].map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="inline-block py-1 hover:text-orange-ink hover:underline">
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {t.sections.map((section) => (
        <section key={section.id} id={section.id} className={`flex flex-col gap-3 ${SECTION_OFFSET}`}>
          <h2 className="font-display text-xl font-medium text-navy">{section.title}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="leading-relaxed text-ink">
              <WithSupportLink text={paragraph} />
            </p>
          ))}
          {section.steps.length > 0 && (
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 leading-relaxed text-ink">
              {section.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {section.id === "what" && (
            <p className="leading-relaxed text-ink">
              {t.aboutSentence.split("{link}")[0]}
              <Link href="/about" className="font-medium text-navy underline underline-offset-2 hover:text-orange-ink">
                {t.aboutLinkLabel}
              </Link>
              {t.aboutSentence.split("{link}")[1]}
            </p>
          )}
          {section.id === "token" && (
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-navy">{t.packagesLabel}</p>
              <ul className="text-sm text-ink-soft">
                {packages.map((pkg) => (
                  <li key={pkg.id}>
                    {dictionary.tokenPurchase.packageTokens.replace("{count}", String(pkg.tokens))} — {formatTryPrice(pkg.priceTry, locale)}
                  </li>
                ))}
              </ul>
              <Link href="/tokens" className="self-start text-sm font-medium text-orange-ink underline underline-offset-2">
                {dictionary.nav.buyTokens}
              </Link>
            </div>
          )}
          {section.id === "privacy" && (
            <Link href="/privacy" className="self-start text-sm font-medium text-orange-ink underline underline-offset-2">
              {t.privacyLinkLabel}
            </Link>
          )}
        </section>
      ))}

      <section id="faq" className={`flex flex-col gap-3 ${SECTION_OFFSET}`}>
        <h2 className="font-display text-xl font-medium text-navy">{t.faqTitle}</h2>
        {t.faq.map((item) => (
          <details key={item.question} className="rounded-lg border border-border bg-surface px-4 py-3">
            <summary className="cursor-pointer font-medium text-navy">{item.question}</summary>
            <p className="pt-2 leading-relaxed text-ink-soft">
              <WithSupportLink text={item.answer} />
            </p>
          </details>
        ))}
      </section>
    </PageContainer>
  );
}
