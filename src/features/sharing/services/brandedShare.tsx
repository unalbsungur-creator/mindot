import type { CSSProperties, ReactNode } from "react";
import { ImageResponse } from "next/og";
import { getNoteTemplate } from "@/features/notes/config/templates";
import { ensurePdfMeasureFontsLoaded, sloganMeasure } from "@/features/memories/services/pdfTextMeasure";
import type { LogoTagline } from "../lib/shareCardData";
import { CARD_SHADOW, logoTaglineLine, shareBackgroundFile, type ShareLayout, type ShareLine } from "../lib/shareDesign";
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

async function loadShareImage(name: string): Promise<string> {
  const bytes = await readPublicAsset(`/images/share/${name}.png`);
  return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
}

export function loadCardShadow(): Promise<string> {
  return loadShareImage(CARD_SHADOW.file);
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

/** The line under the untagged logo, laid out like the logo file's own: the middle part bold and orange. */
function taglineBlock(layout: ShareLayout, { lead, highlight, tail }: LogoTagline): ReactNode {
  const line = logoTaglineLine(layout);
  const regular = sloganMeasure("modern", 0);
  const bold = sloganMeasure("bold", 0);
  const measured = regular(`${lead}  ${tail}`, line.fontSize) + bold(highlight, line.fontSize);
  const fontSize = line.fontSize * Math.min(1, line.width / measured);
  return (
    <div style={centred(line, fontSize * 1.4)}>
      <div style={{ display: "flex", justifyContent: "center", fontSize, color: "#FFFFFF", whiteSpace: "pre" }}>
        <span>{`${lead} `}</span>
        <span style={{ color: ORANGE, fontWeight: 700 }}>{highlight}</span>
        <span>{` ${tail}`}</span>
      </div>
    </div>
  );
}

/** A shaped, round or see-through card would show the shadow's square corners. */
function castsShadow(templateId: string): boolean {
  const template = getNoteTemplate(templateId);
  if (template.surface) return true;
  return !isImageBacked(template) && ["sticky", "rect", "index", "notebook", "polaroid", "minimal", "vintage"].includes(template.shape);
}

/**
 * The soft shadow under a card (lib/shareDesign.ts `CARD_SHADOW`). A prepared
 * picture, not `boxShadow`: Satori's blur costs about half a second for one
 * large card, and stacked see-through rectangles nearly as much.
 */
function cardShadow(picture: string, width: number, height: number): ReactNode {
  const marginX = (width * CARD_SHADOW.margin) / CARD_SHADOW.card;
  const marginY = (height * CARD_SHADOW.margin) / CARD_SHADOW.card;
  const size = { width: Math.round(width + marginX * 2), height: Math.round(height + marginY * 2) };
  return (
    // eslint-disable-next-line @next/next/no-img-element -- server-generated composite, not an optimizable next/image asset
    <img src={picture} alt="" {...size} style={{ position: "absolute", left: -marginX, top: width * CARD_SHADOW.drop - marginY, ...size }} />
  );
}

/** A card in its place: its shadow, its backing (see-through cards would show the navy page), then the card. */
export function placedCard({
  key,
  templateId,
  x,
  y,
  width,
  height,
  backing,
  shadow,
  children,
}: {
  key: number | string;
  templateId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  backing: CardBacking;
  /** `loadCardShadow()`'s picture. */
  shadow: string;
  children: ReactNode;
}): ReactNode {
  return (
    <div key={key} style={{ position: "absolute", left: x, top: y, width, height, display: "flex" }}>
      {castsShadow(templateId) && cardShadow(shadow, width, height)}
      {backing && <div style={cardBackingStyle(backing, getNoteTemplate(templateId), width, height)} />}
      {children}
    </div>
  );
}

export interface BrandedImageInput {
  layout: ShareLayout;
  fonts: LoadedFont[];
  /** The brand slogan, worded in the note's language. */
  slogan?: string | null;
  /** The logo's line in the note's language; `null` keeps the logo file's own Turkish one. */
  logoTagline?: LogoTagline | null;
  date?: string | null;
  name?: string | null;
  /** The cards and anything else inside the panel, absolutely positioned. */
  children: ReactNode;
}

export async function brandedImage({ layout, fonts, slogan, logoTagline, date, name, children }: BrandedImageInput): Promise<ImageResponse> {
  const [background] = await Promise.all([loadShareImage(shareBackgroundFile(layout, Boolean(logoTagline))), ensurePdfMeasureFontsLoaded()]);
  const { width, height } = layout;
  return new ImageResponse(
    (
      <div style={{ position: "relative", width, height, display: "flex", overflow: "hidden", fontFamily: SHARE_FONT_FAMILY }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- server-generated composite, not an optimizable next/image asset */}
        <img src={background} alt="" width={width} height={height} style={{ position: "absolute", top: 0, left: 0, width, height }} />
        {logoTagline ? taglineBlock(layout, logoTagline) : null}
        {name && layout.name ? textLine(layout.name, name, CREAM) : null}
        {children}
        {date ? textLine(layout.date, date, MUTED) : null}
        {slogan ? sloganBlock(layout, slogan) : null}
      </div>
    ),
    { width, height, fonts }
  );
}
