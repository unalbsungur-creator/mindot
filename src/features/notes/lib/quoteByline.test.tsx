import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BoardTileMessage } from "@/features/board/types";
import { Note } from "@/features/notes/components/Note";
import type { NoteData } from "@/features/notes/types";
import { toShareCardNote } from "@/features/sharing/lib/shareCardData";
import { MemoryNoteCard } from "@/features/sharing/services/noteCardSatori";
import { getDictionary } from "@/i18n/translations";
import { quoteBylineLines } from "./quoteByline";

const tr = getDictionary("tr").quote;
const en = getDictionary("en").quote;

describe("quoteBylineLines", () => {
  it("names the quote's author only", () => {
    assert.deepEqual(quoteBylineLines("Nâzım Hikmet", tr), { authorLine: "— Nâzım Hikmet" });
    assert.deepEqual(quoteBylineLines("Maya Angelou", en), { authorLine: "— Maya Angelou" });
  });

  it("reads an unknown author in the given language", () => {
    assert.deepEqual(quoteBylineLines(null, tr), { authorLine: "— Bilinmiyor" });
    assert.deepEqual(quoteBylineLines(null, en), { authorLine: "— Unknown" });
  });

  it("draws no line for a quote whose author isn't entered yet (\"\") — the write preview", () => {
    assert.deepEqual(quoteBylineLines("", tr), { authorLine: null });
  });
});

/** Every language's old "shared by" wording: none of it may appear on any card. */
const SHARED_BY = /paylaşan|shared by|geteilt von|partagé par|compartido por/i;

function note(overrides: Partial<NoteData>): NoteData {
  return {
    id: "n1",
    content: "Yaşamak bir ağaç gibi tek ve hür ve bir orman gibi kardeşçesine.",
    authorName: "Ayşe",
    templateId: "standard-classic",
    size: "md",
    rotation: 0,
    position: { top: "0%", left: "0%" },
    language: "tr",
    ...overrides,
  };
}

/** The visible text of a rendered card, tags stripped and entities decoded. */
function textOf(html: string): string {
  return html.replace(/<[^>]+>/g, "\n").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\n+/g, "\n");
}

describe("Note — the card on the board, the wall, the write preview", () => {
  // A spacious image card (standard-classic), a CSS-drawn card (classic-yellow — its image is only a picker
  // thumbnail) and the football disc; the compact Special Day image cards are covered by the iPad measurement.
  const templates = ["standard-classic", "classic-yellow", "sport-yellow-red"];

  it("keeps own words' single byline exactly as before", () => {
    for (const templateId of templates) {
      const text = textOf(renderToStaticMarkup(<Note variant="static" note={note({ templateId })} />));
      assert.match(text, /— Ayşe/, templateId);
      assert.doesNotMatch(text, /paylaşan/, templateId);
    }
  });

  it("signs a quote with its author only, on every live card kind and in every language — never who shared it", () => {
    for (const templateId of templates) {
      for (const authorName of ["Ayşe", "anonymous"]) {
        const text = textOf(renderToStaticMarkup(<Note variant="static" note={note({ templateId, authorName, isQuote: true, quoteAuthor: "Nâzım Hikmet" })} />));
        const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
        assert.ok(lines.includes("— Nâzım Hikmet"), `${templateId}: ${lines.join(" | ")}`);
        assert.doesNotMatch(text, SHARED_BY, templateId);
        assert.doesNotMatch(text, /Ayşe|anonim/, templateId);
      }
    }
  });

  it("shows no signature in the write preview while the author is still empty", () => {
    const text = textOf(renderToStaticMarkup(<Note variant="static" note={note({ isQuote: true, quoteAuthor: "" })} />));
    assert.doesNotMatch(text, /Bilinmiyor|Ayşe|—/);
  });

  it("reads an unknown author", () => {
    const text = textOf(renderToStaticMarkup(<Note variant="static" note={note({ authorName: "anonymous", isQuote: true, quoteAuthor: null })} />));
    assert.match(text, /— Bilinmiyor/);
    assert.doesNotMatch(text, SHARED_BY);
  });
});

/** Every string in a Satori element tree (MemoryNoteCard is a plain, hook-free function). */
function satoriText(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(satoriText);
  if (isValidElement(node)) {
    const { type, props } = node as { type: unknown; props: { children?: ReactNode } };
    if (typeof type === "function") return satoriText((type as (p: unknown) => ReactNode)(props));
    return satoriText(props.children);
  }
  return [];
}

const boardMessage = (overrides: Partial<BoardTileMessage>): BoardTileMessage => ({
  id: "m1",
  content: "Ne kadar güzel bir gün.",
  templateId: "classic-yellow",
  fontFamily: "modern",
  position: { x: 0.5, y: 0.5 },
  rotation: 0,
  language: "tr",
  createdAt: "2026-11-08T10:00:00.000Z",
  showDate: true,
  author: { displayName: "Ayşe", image: null },
  likeCount: 0,
  ...overrides,
});

describe("MemoryNoteCard — the share image and the PDF card", () => {
  it("words the quote's line in the note's own language, without the sharer", () => {
    const share = toShareCardNote(boardMessage({ isQuote: true, quoteAuthor: "Orhan Veli" }));
    assert.deepEqual(share.quote, { authorLine: "— Orhan Veli" });
    const english = toShareCardNote(boardMessage({ language: "en", author: null, isQuote: true, quoteAuthor: null }));
    assert.deepEqual(english.quote, { authorLine: "— Unknown" });
    assert.equal(toShareCardNote(boardMessage({})).quote, null);
  });

  it("draws the author line alone on CSS, compact and spacious image, and football cards", () => {
    const quote = { authorLine: "— Orhan Veli" };
    for (const templateId of ["classic-yellow", "celebration-spark", "sport-yellow-red", "standard-classic"]) {
      const text = satoriText(
        <MemoryNoteCard content="Ne kadar güzel bir gün." authorName="Ayşe" quote={quote} templateId={templateId} fontFamily="modern" rotation={0} width={600} artworkDataUri="data:image/png;base64," />
      );
      assert.ok(text.includes("— Orhan Veli"), `${templateId}: ${text.join(" | ")}`);
      assert.doesNotMatch(text.join(" "), SHARED_BY, templateId);
      assert.doesNotMatch(text.join(" "), /Ayşe/, templateId);
    }
  });

  it("carries a date only when the writer shows it", () => {
    const dated = toShareCardNote(boardMessage({ showDate: true }));
    assert.equal(dated.date, "08.11.2026");
    assert.equal(dated.createdAt, "2026-11-08T10:00:00.000Z");
    for (const showDate of [false, undefined]) {
      const hidden = toShareCardNote(boardMessage({ showDate }));
      assert.equal(hidden.date, null);
      assert.equal(hidden.createdAt, null);
    }
  });

  it("keeps own words' “— {name}” line", () => {
    const text = satoriText(
      <MemoryNoteCard content="Ne kadar güzel bir gün." authorName="Ayşe" templateId="classic-yellow" fontFamily="modern" rotation={0} width={600} />
    );
    assert.ok(text.join("").includes("— Ayşe"));
    assert.ok(!text.join("").includes("paylaşan"));
  });
});
