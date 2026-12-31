import { matchBrowserLocale } from "@/i18n/config";
import { PRODUCTION_SITE_URL } from "@/lib/siteConfig";
import { CARD_DATE_TIME_ZONE } from "@/features/notes/lib/cardDate";
import { sloganForLanguage } from "@/features/sharing/lib/shareCardData";
import { formatPdfDownloadDate } from "./pdfDownloadDate";

/** The page's printed words, exactly as services/memoryImage.tsx derives them. */
export function pdfPageTexts(createdAt: string | null | undefined, language: string) {
  return {
    slogan: sloganForLanguage(language),
    date: createdAt ? formatPdfDownloadDate(new Date(createdAt), matchBrowserLocale(language), CARD_DATE_TIME_ZONE) : null,
    domain: new URL(PRODUCTION_SITE_URL).host.toUpperCase(),
  };
}
