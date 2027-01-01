/**
 * The one design of the free share images (a card or a personal wall): a
 * dark navy page with the logo, two clusters of dots in the corners and a
 * rounded panel holding the card(s), the brand slogan, a divider and the
 * domain.
 *
 * Everything that is the same on every image is a prepared picture
 * (public/images/share/bg-<layout>.png, made by
 * `npx tsx scripts/generate-share-backgrounds.ts`); the renderer only adds
 * the card(s) and the language-dependent text. Both read these numbers, so
 * rerun the script after changing the panel, the logo or the divider.
 */

/** Bump when the images' look changes: it is part of every share image URL the app asks for. */
export const SHARE_DESIGN_VERSION = "2";

/**
 * The soft shadow under a card: one small prepared picture of a blurred
 * square, stretched to the card's shape. `card` is the square's side in it,
 * `margin` the room around it for the blur; `drop` moves it down, as a
 * fraction of the card's width.
 */
export const CARD_SHADOW = { file: "card-shadow", card: 200, margin: 28, blur: 10, opacity: 0.6, drop: 0.025 } as const;

export interface ShareBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One centred line of text: its vertical middle and size; `x`/`width` is the column it is centred in. */
export interface ShareLine {
  x: number;
  width: number;
  centerY: number;
  fontSize: number;
}

export interface ShareLayout {
  /** File name under public/images/share/, without extension. */
  background: string;
  width: number;
  height: number;
  /** The logo file's own rectangle (height follows its aspect ratio). */
  logo: { x: number; y: number; width: number };
  panel: ShareBox;
  /** Where the card, or the wall's grid, goes. */
  cards: ShareBox;
  /** The card's date, when its writer shows it. */
  date: ShareLine;
  slogan: ShareLine;
  /** Baked into the background. */
  divider: { x: number; width: number; y: number };
  /** Baked into the background; `textWidth` is the letter-spaced domain's width. */
  domain: ShareLine & { textWidth: number };
  /** The wall owner's name (wall images only). */
  name?: ShareLine;
  /** Dot clusters: radius of the arc and the dots' size factor. */
  dots: { radius: number; scale: number };
}

const column = (x: number, width: number, centerY: number, fontSize: number): ShareLine => ({ x, width, centerY, fontSize });

const STORY: ShareLayout = {
  background: "bg-story",
  width: 1080,
  height: 1920,
  logo: { x: 190, y: 71, width: 700 },
  panel: { x: 90, y: 600, width: 900, height: 1140 },
  cards: { x: 196, y: 660, width: 688, height: 860 },
  date: column(90, 900, 1553, 20),
  slogan: column(130, 820, 1605, 43),
  divider: { x: 340, width: 400, y: 1660 },
  domain: { ...column(90, 900, 1705, 26), textWidth: 287 },
  dots: { radius: 214, scale: 1 },
};

const SQUARE: ShareLayout = {
  background: "bg-square",
  width: 1080,
  height: 1080,
  logo: { x: 325, y: 25, width: 430 },
  panel: { x: 200, y: 300, width: 680, height: 740 },
  cards: { x: 260, y: 336, width: 560, height: 477 },
  date: column(200, 680, 838, 15),
  slogan: column(230, 620, 877, 31),
  divider: { x: 340, width: 400, y: 922 },
  domain: { ...column(200, 680, 961, 22), textWidth: 238 },
  dots: { radius: 128, scale: 0.82 },
};

/** Link previews (1200×630): the brand on the left, the panel with the card on the right. */
const OG: ShareLayout = {
  background: "bg-og",
  width: 1200,
  height: 630,
  logo: { x: 50, y: 70, width: 470 },
  panel: { x: 580, y: 40, width: 560, height: 550 },
  cards: { x: 620, y: 68, width: 480, height: 494 },
  date: column(40, 490, 552, 16),
  slogan: column(45, 480, 420, 30),
  divider: { x: 135, width: 300, y: 465 },
  domain: { ...column(40, 490, 505, 20), textWidth: 225 },
  dots: { radius: 110, scale: 0.72 },
};

const CARD_LAYOUTS: Record<string, ShareLayout> = { story: STORY, square: SQUARE, og: OG };

const WALL_LAYOUTS: Record<string, ShareLayout> = {
  story: {
    ...STORY,
    background: "bg-wall-story",
    panel: { x: 60, y: 560, width: 960, height: 1200 },
    cards: { x: 100, y: 662, width: 880, height: 868 },
    name: column(60, 960, 615, 34),
  },
  square: {
    ...SQUARE,
    background: "bg-wall-square",
    panel: { x: 60, y: 280, width: 960, height: 775 },
    cards: { x: 90, y: 350, width: 900, height: 515 },
    date: column(60, 960, 880, 15),
    slogan: column(100, 880, 912, 31),
    divider: { x: 340, width: 400, y: 955 },
    domain: { ...column(60, 960, 998, 22), textWidth: 238 },
    name: column(60, 960, 315, 26),
  },
  // The same picture as a card's link preview; the name takes the panel's top.
  og: { ...OG, cards: { x: 605, y: 106, width: 510, height: 462 }, name: column(580, 560, 74, 24) },
};

/** The layout of a single card's share image, or `null` for a format that has its own composition (print). */
export function cardShareLayout(formatId: string): ShareLayout | null {
  return CARD_LAYOUTS[formatId] ?? null;
}

export function wallShareLayout(formatId: string): ShareLayout | null {
  return WALL_LAYOUTS[formatId] ?? null;
}

/**
 * The logo file (824×504), in its own pixels: where its Turkish tagline sits,
 * and the row below the wordmark from which the untagged logo is cut off.
 */
export const LOGO_FILE = { width: 824, cutRow: 372, tagline: { centerX: 420, centerY: 399, fontSize: 25.5, maxWidth: 640 } } as const;

/** The background carrying the logo with its own (Turkish) tagline, or the one whose logo has none. */
export function shareBackgroundFile(layout: ShareLayout, untagged: boolean): string {
  return untagged ? `${layout.background}-intl` : layout.background;
}

/** Where another language's tagline is typed: the place the file's own line has. */
export function logoTaglineLine(layout: ShareLayout): ShareLine {
  const unit = layout.logo.width / LOGO_FILE.width;
  const { centerX, centerY, fontSize, maxWidth } = LOGO_FILE.tagline;
  return column(layout.logo.x + (centerX - maxWidth / 2) * unit, maxWidth * unit, layout.logo.y + centerY * unit, fontSize * unit);
}

/** Every distinct background file, for the generator and its tests. */
export function shareBackgroundLayouts(): ShareLayout[] {
  const all = [...Object.values(CARD_LAYOUTS), ...Object.values(WALL_LAYOUTS)];
  return [...new Map(all.map((layout) => [layout.background, layout])).values()];
}
