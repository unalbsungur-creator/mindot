import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { normalizeCardContent, normalizeMessageContent } from "@/features/messages/lib/messageContent";
import { MemoryNoteCard } from "@/features/sharing/services/noteCardSatori";
import { Note } from "../components/Note";
import { noteTemplates } from "../config/templates";
import type { NoteData, NoteTextFontFamily } from "../types";
import { cardTextGeometry, cardTextKind, layoutCardText, LINE_INSET_EM, measureCardText } from "./cardText";
import { noteDisplayContent } from "./displayContent";
import { estimateNoteFootprint } from "./footprint";
import { breakLine, cardLineAligns, cardTextLength, encodeLineByLine, isLineByLine, LINE_SEPARATOR, pasteLines, plainCardText, toLineBoxes, toLineByLineDraft } from "./lineText";

const FONTS: NoteTextFontFamily[] = ["modern", "classic", "handwritten", "typewriter", "serif", "mono", "elegant", "bold"];
const SAYING = ["Bazen,", "Akışına bırakmak gerekir;", "Yaprakları, suyu, mevsimleri,", "Olayları ve insanları...", "Ve bekleyip görmek gerekir", "sonuçları..."];
const CARD = encodeLineByLine(SAYING);
/** One line far too long for any card, among short ones. */
const LONG_LINE = encodeLineByLine(["Kısa", "Hayatta en hakiki mürşit ilimdir, fendir; ilim ve fennin haricinde mürşit aramak gaflettir, cehalettir, dalalettir, unutmayın.", "Son"]);

function texts(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(texts);
  if (typeof node === "string") return [node];
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  if (typeof node.type === "function") return texts((node.type as (props: unknown) => ReactNode)(node.props));
  return texts(node.props.children);
}

/** The `textAlign` of each line row a Satori card draws. */
function rowAligns(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(rowAligns);
  if (!isValidElement<{ children?: ReactNode; style?: { width?: string; whiteSpace?: string; textAlign?: string } }>(node)) return [];
  if (typeof node.type === "function") return rowAligns((node.type as (props: unknown) => ReactNode)(node.props));
  const style = node.props.style;
  if (style?.width === "100%" && style.whiteSpace === "pre") return [style.textAlign ?? "auto"];
  return rowAligns(node.props.children);
}

describe("line by line: the stored text", () => {
  it("skips blank lines, trims, and keeps at most six lines", () => {
    assert.equal(normalizeCardContent("  Bir  \n\n\n İki \n   \nÜç", true), ["Bir", "İki", "Üç"].join(LINE_SEPARATOR));
    assert.equal(normalizeCardContent("1\n2\n3\n4\n5\n6\n7\n8", true), ["1", "2", "3", "4", "5", "6 7 8"].join(LINE_SEPARATOR));
    assert.equal(normalizeCardContent(" \n \n", true), "");
    assert.ok(isLineByLine(normalizeCardContent("Tek satır", true)));
    assert.equal(plainCardText(normalizeCardContent("Tek satır", true)), "Tek satır");
  });

  it("counts the lines' characters, not their breaks", () => {
    assert.equal(cardTextLength(normalizeCardContent(["a".repeat(75), "b".repeat(75)].join("\n"), true)), 150);
    assert.equal(cardTextLength(encodeLineByLine(["tek"])), 3);
    assert.equal(cardTextLength("iki\nsatır"), 9);
  });

  it("cannot be produced by a writer's own text", () => {
    assert.equal(normalizeCardContent(`Bir${LINE_SEPARATOR}İki`, false), "Bir\nİki");
    assert.equal(normalizeMessageContent(`${LINE_SEPARATOR}Bir`), "Bir");
  });

  it("free text keeps at most six lines too", () => {
    assert.equal(normalizeMessageContent("1\n2\n3\n4\n5\n6\n7\n8"), "1\n2\n3\n4\n5\n6 7 8");
    assert.equal(normalizeMessageContent("1\n\n2\n\n3\n\n4"), "1\n2\n3\n4");
    assert.equal(normalizeMessageContent("1\n\n2\n3\n4\n5"), "1\n\n2\n3\n4\n5");
    assert.equal(normalizeMessageContent("  Bir \n   İki  "), "Bir\nİki");
  });

  it("strips a quote card's own marks without losing the lines", () => {
    assert.equal(noteDisplayContent("standard-quote", encodeLineByLine(["“Bir", "İki”"])), encodeLineByLine(["Bir", "İki"]));
    assert.equal(noteDisplayContent("standard-quote", encodeLineByLine(["“Bir”"])), encodeLineByLine(["Bir"]));
  });
});

describe("line by line: a line's own alignment", () => {
  const ALIGNED = encodeLineByLine(SAYING, ["left", "center", "right", undefined, "center", "right"]);
  const EXPECTED = ["left", "center", "right", undefined, "center", "right"];

  it("survives storing, quote-mark stripping and plain text", () => {
    assert.deepEqual(cardLineAligns(ALIGNED), EXPECTED);
    assert.deepEqual(cardLineAligns(noteDisplayContent("standard-quote", ALIGNED)), EXPECTED);
    assert.equal(plainCardText(ALIGNED), SAYING.join("\n"));
    assert.equal(cardTextLength(ALIGNED), cardTextLength(CARD));
    assert.equal(normalizeMessageContent("\u2063Bir\u2064"), "Bir");
  });

  it("travels with its line on Enter and paste", () => {
    const entered = breakLine(toLineBoxes("abcd\nef"), 0, 2, 2, ["right", "center"]);
    assert.deepEqual(entered.lines.slice(0, 3), ["ab", "cd", "ef"]);
    assert.deepEqual(entered.aligns.slice(0, 3), ["right", "right", "center"]);
    const pasted = pasteLines(toLineBoxes("a\nz"), 0, 1, 1, "\nb", 150, ["center", "right"]);
    assert.deepEqual(pasted.lines.slice(0, 2), ["ab", "z"]);
    assert.deepEqual(pasted.aligns.slice(0, 2), ["center", "right"]);
  });

  it("is drawn on the DOM card and the share image / PDF, except the football disc", () => {
    for (const templateId of ["classic-yellow", "standard-classic", "standard-quote", "valentines-heart"]) {
      const note: NoteData = { id: "n", content: ALIGNED, authorName: "Ali", templateId, fontFamily: "modern", size: "md", rotation: 0, position: { top: "0%", left: "0%" } };
      const dom = renderToStaticMarkup(<Note variant="static" note={note} />);
      const drawn = [...dom.matchAll(/<span class="block w-full ?(text-\w+)?">/g)].map((match) => match[1]);
      assert.deepEqual(drawn, EXPECTED.map((align) => (align ? `text-${align}` : undefined)), templateId);
      const card = <MemoryNoteCard content={ALIGNED} authorName="Ali" templateId={templateId} fontFamily="modern" textAlign="center" rotation={0} width={600} artworkDataUri="data:image/png;base64," />;
      assert.deepEqual(rowAligns(card), EXPECTED.map((align) => align ?? "center"), templateId);
    }
    const disc: NoteData = { id: "n", content: ALIGNED, authorName: "Ali", templateId: "sport-yellow-red", size: "md", rotation: 0, position: { top: "0%", left: "0%" } };
    assert.ok(!renderToStaticMarkup(<Note variant="static" note={disc} />).includes("block w-full"));
  });

  it("keeps an image card's lines clear of the box's sides", () => {
    for (const template of noteTemplates) {
      const image = ["spacious", "compact"].includes(cardTextKind(template));
      const layout = layoutCardText({ templateId: template.id, content: CARD, fontFamily: "modern", rows: { main: true } });
      assert.equal(layout.inset, image ? layout.fontSize * LINE_INSET_EM : 0, template.id);
      if (image) for (const line of layout.lines) assert.ok(measureCardText(line, "modern", layout.fontSize) <= layout.geometry.box.width - 2 * layout.inset, `${template.id}: ${line}`);
      assert.equal(layoutCardText({ templateId: template.id, content: SAYING.join("\n"), fontFamily: "modern", rows: { main: true } }).inset, 0, template.id);
    }
  });
});

describe("line by line: the boxes", () => {
  it("turns existing text into lines", () => {
    assert.equal(toLineByLineDraft("Bir\n\nİki "), "Bir\nİki");
    assert.deepEqual(toLineBoxes("Bir\nİki"), ["Bir", "İki", "", "", "", ""]);
  });

  it("Enter moves to the next box, taking the text after the caret", () => {
    assert.deepEqual(breakLine(toLineBoxes("BirİKi"), 0, 3, 3), { lines: ["Bir", "İKi", "", "", "", ""], aligns: [undefined, undefined, undefined, undefined, undefined, undefined], index: 1, caret: 0 });
    assert.deepEqual(breakLine(toLineBoxes("ab\ncd"), 0, 1, 1).lines, ["a", "b", "cd", "", "", ""]);
    assert.equal(breakLine(toLineBoxes("ab"), 0, 2, 2).index, 1);
    assert.equal(breakLine(toLineBoxes("1\n2\n3\n4\n5\n6"), 5, 1, 1).index, 5);
  });

  it("spreads a multi-line paste over the boxes; past the sixth it joins the last", () => {
    const pasted = pasteLines(toLineBoxes(""), 0, 0, 0, SAYING.join("\r\n"), 200);
    assert.deepEqual(pasted.lines, SAYING);
    assert.equal(pasted.index, 5);
    assert.deepEqual(pasteLines(toLineBoxes(""), 0, 0, 0, "1\n\n2\n3\n4\n5\n6\n7\n8", 150).lines, ["1", "2", "3", "4", "5", "6 7 8"]);
    assert.deepEqual(pasteLines(toLineBoxes("a\n\n\n\n\n"), 1, 0, 0, "b\nc", 150).lines, ["a", "b", "c", "", "", ""]);
  });

  it("never pastes past the card's limit", () => {
    const { lines } = pasteLines(toLineBoxes(""), 0, 0, 0, `${"a".repeat(80)}\n${"b".repeat(80)}`, 100);
    assert.equal(lines.join("").length, 100);
  });
});

describe("line by line: the card", () => {
  for (const template of noteTemplates) {
    it(`${template.id}: keeps the writer's lines, fitting width and height, in every font`, () => {
      for (const fontFamily of FONTS) {
        const content = noteDisplayContent(template.id, CARD);
        const layout = layoutCardText({ templateId: template.id, content, fontFamily, rows: { main: true } });
        // Only a line wider than the box at the smallest size may wrap: a fixed-width font on the small discs and Special Day boxes.
        const inset = ["spacious", "compact"].includes(cardTextKind(template)) ? layout.geometry.minPx * LINE_INSET_EM : 0;
        const holds = SAYING.every((line) => measureCardText(line, fontFamily, layout.geometry.minPx) <= layout.geometry.box.width * 0.99 - 2 * inset);
        if (template.contentTextSize === "spacious" || cardTextKind(template) === "growing" || fontFamily === "modern") assert.ok(holds, `${fontFamily} should hold the saying`);
        if (holds) assert.deepEqual(layout.lines, SAYING, fontFamily);
        else assert.equal(layout.lines.join(" "), SAYING.join(" "), fontFamily);
        assert.ok(layout.fontSize <= layout.geometry.maxPx + 1e-9, fontFamily);
        assert.ok(layout.fits, fontFamily);
        for (const line of layout.lines) if (holds) assert.ok(measureCardText(line, fontFamily, layout.fontSize) <= layout.geometry.box.width, `${fontFamily}: ${line}`);
        if (layout.geometry.box.height !== null) assert.ok(layout.textHeight + layout.bylineReserve <= layout.geometry.box.height, fontFamily);
      }
    });

    it(`${template.id}: wraps only a line too long for the smallest size, cutting nothing`, () => {
      const layout = layoutCardText({ templateId: template.id, content: LONG_LINE, fontFamily: "modern", rows: { main: true } });
      assert.equal(layout.lines[0], "Kısa");
      assert.equal(layout.lines.at(-1), "Son");
      assert.ok(layout.lines.length > 3);
      assert.equal(layout.lines.join(" "), plainCardText(LONG_LINE).split("\n").join(" "));
      assert.ok(layout.fits);
    });
  }

  it("draws the same lines in the DOM and in the share image / PDF", () => {
    for (const templateId of ["classic-yellow", "standard-classic", "standard-quote", "sport-yellow-red"]) {
      const note: NoteData = { id: "n", content: CARD, authorName: "Ali", templateId, fontFamily: "modern", size: "md", rotation: 0, position: { top: "0%", left: "0%" } };
      const dom = renderToStaticMarkup(<Note variant="static" note={note} />);
      assert.ok(dom.includes(SAYING.join("\n")), `${templateId}: DOM`);
      assert.match(dom, /class="[^"]*whitespace-pre[ "]/, templateId);
      assert.ok(!dom.includes(LINE_SEPARATOR), templateId);
      const satori = texts(<MemoryNoteCard content={CARD} authorName="Ali" templateId={templateId} fontFamily="modern" rotation={0} width={600} artworkDataUri="data:image/png;base64," />);
      assert.ok(satori.includes(SAYING.join("\n")), `${templateId}: Satori`);
    }
  });

  it("keeps the writer's alignment and the card's own maximum size", () => {
    const template = noteTemplates.find((t) => cardTextKind(t) === "growing")!;
    const short = layoutCardText({ templateId: template.id, content: encodeLineByLine(["Az", "söz"]), fontFamily: "modern", rows: { main: true } });
    assert.equal(short.fontSize, cardTextGeometry(template, "modern", "").maxPx);
    const note: NoteData = { id: "n", content: CARD, authorName: "Ali", templateId: template.id, textAlign: "right", size: "md", rotation: 0, position: { top: "0%", left: "0%" } };
    assert.match(renderToStaticMarkup(<Note variant="static" note={note} />), /whitespace-pre text-ink[^"]*text-right/);
  });

  it("gives the board a footprint tall enough for its lines", () => {
    const layout = layoutCardText({ templateId: "classic-yellow", content: CARD, fontFamily: "modern", rows: { main: true } });
    assert.ok(estimateNoteFootprint("classic-yellow", CARD, "modern").height >= layout.textHeight + 32 + 12);
  });
});
