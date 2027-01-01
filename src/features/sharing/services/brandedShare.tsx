import type { CSSProperties, ReactNode } from "react";
import { ImageResponse } from "next/og";
import { getNoteTemplate } from "@/features/notes/config/templates";
import { PDF_PAPER_COLORS } from "@/features/memories/services/pdfPalette";
import { ensurePdfMeasureFontsLoaded, sloganMeasure } from "@/features/memories/services/pdfTextMeasure";
import type { ShareLayout, ShareLine } from "../lib/shareDesign";
import { layoutSlogan } from "../lib/sloganLayout";
import { cardBackingStyle, type CardBacking } from "./cardBackingStyle";
import { isImageBacked } from "./noteCardSatori";
import { readPublicAsset } from "./publicAsset";
import { SHARE_FONT_FAMILY, type LoadedFont } from "./shareFonts";

/**
 * The drawing shared by every share image in the one design
 * (lib/shareDesign.ts): the prepared background picture, the card(s) on top
 * with a soft shadow, and the text that depends on the card — the slogan in
 * the note's language, the date, a wall owner's name.
 */

const ORANGE = "#F2761E";
const CREAM = "#F4EDE0";
const MUTED = "#AAB6C8";

const SLOGAN_LETTER_SPACING_EM = 0.22;

export async function loadShareBackground(layout: ShareLayout): Promise<string> {
  const bytes = await readPublicAsset(`/images/share/${layout.background}.png`);
  return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
}

const centred = (line: ShareLine, height: number): CSSProperties => ({
  position: "absolute",
  left: line.x,
  top: line.centerY - height / 2,
  width: line.width,
  height,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
});

/**
 * The brand slogan in cream with its last word in orange, letter-spaced, on
 * one line when it fits and else two (lib/sloganLayout.ts). Needs the measure
 * fonts loaded.
 */
function sloganBlock(layout: ShareLayout, slogan: string): ReactNode {
  const line = layout.slogan;
  const measure = sloganMeasure("bold", SLOGAN_LETTER_SPACING_EM);
  // One line if at all possible: a second line would reach the card above.
  let fontSize = line.fontSize;
  while (fontSize > line.fontSize * 0.6 && measure(slogan, fontSize) > line.width) fontSize -= 0.5;
  const fitted = layoutSlogan(slogan, { fontSize, maxWidth: line.width, measure });
  const spacing = SLOGAN_LETTER_SPACING_EM * fitted.fontSize;
  const height = fitted.lines.length * fitted.fontSize * 1.25;
  return (
    <div style={centred(line, height)}>
      {fitted.lines.map((row, index) => (
        <div
          key={index}
          style={{
            display: "flex",
            justifyContent: "center",
            // Satori adds the spacing after the last letter too; the same on the left keeps the line centred.
            paddingLeft: spacing,
            fontFamily: SHARE_FONT_FAMILY,
            fontWeight: 700,
            fontSize: fitted.fontSize,
            lineHeight: 1.25,
            letterSpacing: spacing,
            color: CREAM,
            whiteSpace: "pre",
          }}
        >
          {row.head && <span>{row.tail ? `${row.head} ` : row.head}</span>}
          {row.tail && <span style={{ color: ORANGE }}>{row.tail}</span>}
        </div>
      ))}
    </div>
  );
}

function textLine(line: ShareLine, text: string, color: string, weight: 400 | 700 = 400): ReactNode {
  return (
    <div style={centred(line, line.fontSize * 1.4)}>
      <span style={{ display: "flex", fontSize: line.fontSize, fontWeight: weight, color, whiteSpace: "nowrap" }}>{text}</span>
    </div>
  );
}

/**
 * The soft shadow under a card: drawn by a box of the card's own shape behind
 * it. Only the rectangular cards get one — a shaped, round or see-through card
 * would show the box (which is also why these images ask `MemoryNoteCard` to
 * leave its own box shadow out).
 */
function shadowBoxFor(templateId: string, width: number): CSSProperties | null {
  const template = getNoteTemplate(templateId);
  const scale = width / 176;
  let background: string;
  let radius: number;
  if (template.surface) {
    background = template.surface.background;
    radius = 6 * scale;
  } else if (!isImageBacked(template) && ["sticky", "rect", "index", "notebook", "polaroid", "minimal", "vintage"].includes(template.shape)) {
    background = PDF_PAPER_COLORS[template.paper] ?? PDF_PAPER_COLORS.white;
    radius = (template.shape === "minimal" ? 8 : 4) * scale;
  } else {
    return null;
  }
  return {
    position: "absolute",
    left: 0,
    top: 0,
    width: "100%",
    height: "100%",
    background,
    borderRadius: radius,
    boxShadow: `0 ${Math.round(width * 0.028)}px ${Math.round(width * 0.075)}px rgba(0,0,0,0.5)`,
  };
}

/** A card in its place: its backing (see-through cards would show the navy page), its shadow, then the card. */
export function placedCard({
  key,
  templateId,
  x,
  y,
  width,
  height,
  backing,
  children,
}: {
  key: number | string;
  templateId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  backing: CardBacking;
  children: ReactNode;
}): ReactNode {
  const shadow = shadowBoxFor(templateId, width);
  return (
    <div key={key} style={{ position: "absolute", left: x, top: y, width, height, display: "flex" }}>
      {backing && <div style={cardBackingStyle(backing, getNoteTemplate(templateId), width, height)} />}
      {shadow && <div style={shadow} />}
      {children}
    </div>
  );
}

export interface BrandedImageInput {
  layout: ShareLayout;
  fonts: LoadedFont[];
  /** The brand slogan, worded in the note's language. */
  slogan?: string | null;
  date?: string | null;
  name?: string | null;
  /** The cards and anything else inside the panel, absolutely positioned. */
  children: ReactNode;
}

export async function brandedImage({ layout, fonts, slogan, date, name, children }: BrandedImageInput): Promise<ImageResponse> {
  const [background] = await Promise.all([loadShareBackground(layout), ensurePdfMeasureFontsLoaded()]);
  const { width, height } = layout;
  return new ImageResponse(
    (
      <div style={{ position: "relative", width, height, display: "flex", overflow: "hidden", fontFamily: SHARE_FONT_FAMILY }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- server-generated composite, not an optimizable next/image asset */}
        <img src={background} alt="" width={width} height={height} style={{ position: "absolute", top: 0, left: 0, width, height }} />
        {name && layout.name ? textLine(layout.name, name, CREAM) : null}
        {children}
        {date ? textLine(layout.date, date, MUTED) : null}
        {slogan ? sloganBlock(layout, slogan) : null}
      </div>
    ),
    { width, height, fonts }
  );
}
