/**
 * The calendar a card's creation date is read in, on every surface that
 * prints it (share images, PDF, the owner's archive list): Türkiye time, so
 * a card written between 00:00 and 03:00 there carries that day, not the
 * previous UTC one. Fixed rather than the viewer's zone — the same card must
 * print the same date for everyone.
 */
export const CARD_DATE_TIME_ZONE = "Europe/Istanbul";

/** `DD.MM.YYYY`, the print convention of the share card. */
export function formatCardDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: CARD_DATE_TIME_ZONE }).formatToParts(
    new Date(iso)
  );
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${part("day")}.${part("month")}.${part("year")}`;
}
