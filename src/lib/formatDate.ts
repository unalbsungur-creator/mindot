/**
 * Every date a page shows. A date formatted with the runtime's own zone or
 * language differs between the server (UTC) and the browser, which breaks
 * hydration (React #418). So: always Europe/Istanbul, and the text is put
 * together here from numbers — ICU versions differ in punctuation and spaces,
 * so `Intl`'s own wording is never shown. `formatDate.test.ts` also refuses
 * `toLocale…String` anywhere else in the app.
 */
import type { Locale } from "@/i18n/config";

const TIME_ZONE = "Europe/Istanbul";

const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const DATE_SEPARATOR: Record<Locale, string> = { en: "/", tr: ".", de: ".", fr: "/", es: "/" };
const TIME_SEPARATOR: Record<Locale, string> = { en: ", ", tr: " ", de: ", ", fr: " ", es: ", " };

function read(value: Date | string | number) {
  const found = Object.fromEntries(parts.formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return found as Record<"year" | "month" | "day" | "hour" | "minute", string>;
}

/** Day, month, year: "02.01.2027". */
export function formatDate(value: Date | string | number, locale: Locale): string {
  const { day, month, year } = read(value);
  return [day, month, year].join(DATE_SEPARATOR[locale]);
}

/** "02.01.2027 14:30". */
export function formatDateTime(value: Date | string | number, locale: Locale): string {
  const { hour, minute } = read(value);
  return `${formatDate(value, locale)}${TIME_SEPARATOR[locale]}${hour}:${minute}`;
}

/** The calendar year in Istanbul, the same on the server and in the browser around New Year. */
export function currentYear(now: Date = new Date()): number {
  return Number(read(now).year);
}
