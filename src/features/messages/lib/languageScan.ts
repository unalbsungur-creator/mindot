/**
 * The pure half of `scripts/card-language-scan.ts` and `card-language-fix.ts`:
 * which cards' stored language differs from their text's, and the CSV between
 * the two. `;` and a BOM, so Excel in a Turkish locale opens it in columns.
 */
import { isLocale } from "@/i18n/config";
import { plainCardText } from "@/features/notes/lib/lineText";
import { detectLanguage } from "./detectLanguage";

export interface ScannedCard {
  id: string;
  content: string;
  language: string;
  status: string;
}

export interface LanguageMismatch {
  id: string;
  excerpt: string;
  stored: string;
  detected: string;
  confidence: number;
  status: string;
}

const HEADER = ["kart_kimligi", "metin", "kayitli_dil", "tahmin_edilen_dil", "guven", "durum"];

/** Only cards whose text says a language: a short or ambiguous one is left as it is. */
export function findMismatches(cards: ScannedCard[]): LanguageMismatch[] {
  return cards.flatMap((card) => {
    const detected = detectLanguage(card.content, card.language);
    if (!detected.decided || detected.language === card.language) return [];
    const excerpt = [...plainCardText(card.content).replace(/\s+/g, " ")].slice(0, 40).join("");
    return [{ id: card.id, excerpt, stored: card.language, detected: detected.language, confidence: detected.confidence, status: card.status }];
  });
}

function cell(value: string): string {
  // A spreadsheet would run a cell that starts like a formula.
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: LanguageMismatch[]): string {
  const lines = rows.map((row) =>
    [row.id, row.excerpt, row.stored, row.detected, row.confidence.toFixed(2), row.status].map(cell).join(";")
  );
  return `\uFEFF${[HEADER.join(";"), ...lines].join("\r\n")}\r\n`;
}

function parseLine(line: string): string[] {
  const cells: string[] = [];
  for (const match of line.matchAll(/(?:^|;)("(?:[^"]|"")*"|[^;]*)/g)) {
    const raw = match[1];
    cells.push(raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw);
  }
  return cells;
}

/** The changes a reviewed CSV asks for; rows removed from the file are left alone. Throws on anything unexpected. */
export function parseChanges(csv: string): { id: string; stored: string; detected: string }[] {
  const [header, ...lines] = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line !== "");
  if (header !== HEADER.join(";")) throw new Error("Not a card-language CSV (unexpected header).");
  const seen = new Set<string>();
  return lines.map((line, index) => {
    const [id, , stored, detected] = parseLine(line);
    if (!id || !stored || !detected || !isLocale(detected) || seen.has(id)) throw new Error(`Bad or repeated row ${index + 2}.`);
    seen.add(id);
    return { id, stored, detected };
  });
}
