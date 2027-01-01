import type { LegacyTextFont } from "@/features/notes/types";
import { noteFontFamilyClass } from "@/features/notes/lib/textScale";
import type { Dictionary } from "@/i18n/translations/types";
import { cn } from "@/lib/cn";
import type { FontChoice } from "../server/choices";

const LEGACY_LABELS = {
  modern: "fontModernLabel",
  classic: "fontClassicLabel",
  handwritten: "fontHandwrittenLabel",
  typewriter: "fontTypewriterLabel",
  serif: "fontSerifLabel",
  mono: "fontMonoLabel",
  elegant: "fontElegantLabel",
  bold: "fontBoldLabel",
} as const satisfies Record<LegacyTextFont, keyof Dictionary["write"]>;

/**
 * A font's name, written in that font: the original eight with the page's own
 * fonts, every other one as a drawing — so a list of names downloads no font.
 */
export function FontName({ font, dictionary, className }: { font: FontChoice; dictionary: Dictionary; className?: string }) {
  if (!font.namePath) {
    const id = font.id as LegacyTextFont;
    return <span className={cn(noteFontFamilyClass(id), className)}>{dictionary.write[LEGACY_LABELS[id]]}</span>;
  }
  const [, , width, height] = font.namePath.viewBox.split(" ").map(Number);
  return (
    <svg
      viewBox={font.namePath.viewBox}
      className={cn("h-6 w-auto max-w-none", className)}
      style={{ aspectRatio: `${width} / ${height}` }}
      role="img"
      aria-label={font.name ?? font.id}
      fill="currentColor"
    >
      <path d={font.namePath.d} />
    </svg>
  );
}
