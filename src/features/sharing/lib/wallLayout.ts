/**
 * Where each card goes on a personal wall's share image (and its link
 * preview). Pure: the caller measures each card first — its height/width
 * ratio from `estimateMemoryCardSize`, which is linear in width — so this
 * file needs no fonts, artwork, database or renderer.
 *
 * The rules (product decisions):
 * - at most 6 cards on a square, 8 on a story, in the given order, left to
 *   right then top to bottom; every one of those is drawn, whole;
 * - every card is the same width; a row is as tall as its tallest card;
 * - the number of columns is the one that makes the cards largest inside the
 *   area; among those within FILL_TOLERANCE of the largest, the one whose grid
 *   fills more of the area's height (4 cards on a square: 2 × 2, not a thin row);
 * - the grid is centred in the area, and so is a shorter last row;
 * - a card is never wider than MAX_CARD_WIDTH.
 */

export type WallFormat = "square" | "story" | "og";

export const MAX_CARD_WIDTH = 560;
/** How much card width may be given up for a grid that fills the area better. */
export const FILL_TOLERANCE = 0.08;
export const MAX_WALL_CARDS: Record<WallFormat, number> = { square: 6, story: 8, og: 4 };

export interface WallArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedWallCard {
  /** Position in the input order. */
  index: number;
  row: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WallLayout {
  cards: PlacedWallCard[];
  columns: number;
  /** The one width every card is drawn at. */
  cardWidth: number;
  /** Input indices past the format's maximum, from the end. */
  excluded: number[];
}

/**
 * Lays out cards given their height/width ratios, in order. Indices in the
 * result refer to `aspects`.
 */
export function layoutWallCards(format: WallFormat, aspects: number[], area: WallArea, gap: number): WallLayout {
  const shown = aspects.slice(0, MAX_WALL_CARDS[format]);
  const excluded = aspects.map((_, i) => i).slice(shown.length);
  if (shown.length === 0) return { cards: [], columns: 0, cardWidth: 0, excluded };

  const rowsFor = (columns: number) => {
    const rows: number[][] = [];
    for (let i = 0; i < shown.length; i += columns) rows.push(shown.slice(i, i + columns).map((_, k) => i + k));
    return rows;
  };
  const tallestOf = (rows: number[][]) => rows.map((row) => Math.max(...row.map((i) => shown[i])));

  const options = shown.map((_, i) => {
    const columns = i + 1;
    const rows = rowsFor(columns);
    const aspectSum = tallestOf(rows).reduce((sum, aspect) => sum + aspect, 0);
    const gaps = gap * (rows.length - 1);
    // Only the cards scale; the gaps stay.
    const byWidth = (area.width - gap * (columns - 1)) / columns;
    const cardWidth = Math.min(byWidth, (area.height - gaps) / aspectSum, MAX_CARD_WIDTH);
    return { columns, cardWidth, gridHeight: aspectSum * cardWidth + gaps };
  });
  const widest = Math.max(...options.map((option) => option.cardWidth));
  const best = options
    .filter((option) => option.cardWidth >= widest * (1 - FILL_TOLERANCE))
    .reduce((chosen, option) => (option.gridHeight > chosen.gridHeight + 0.5 ? option : chosen));

  const rows = rowsFor(best.columns);
  const tallest = tallestOf(rows);
  const gridHeight = tallest.reduce((sum, aspect) => sum + aspect * best.cardWidth, 0) + gap * (rows.length - 1);
  const cards: PlacedWallCard[] = [];
  let y = area.y + (area.height - gridHeight) / 2;
  rows.forEach((row, r) => {
    const rowHeight = tallest[r] * best.cardWidth;
    const rowWidth = row.length * best.cardWidth + gap * (row.length - 1);
    let x = area.x + (area.width - rowWidth) / 2;
    row.forEach((index, column) => {
      const height = shown[index] * best.cardWidth;
      cards.push({ index, row: r, column, x, y: y + (rowHeight - height) / 2, width: best.cardWidth, height });
      x += best.cardWidth + gap;
    });
    y += rowHeight + gap;
  });
  return { cards, columns: best.columns, cardWidth: best.cardWidth, excluded };
}
