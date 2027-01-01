import { and, count, eq, notExists, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { cardFonts, messages } from "@/lib/db/schema";
import type { CardFontCategory } from "../types";

export type CardFontRow = typeof cardFonts.$inferSelect;
export type UploadedFontRow = typeof cardFonts.$inferInsert;

export interface CardFontRepository {
  list(): Promise<CardFontRow[]>;
  get(id: string): Promise<CardFontRow | null>;
  /** Creates the settings row of a shipped font on its first change. */
  saveSettings(rows: { id: string; category: CardFontCategory; enabled: boolean; position: number }[]): Promise<void>;
  insertUploaded(row: UploadedFontRow): Promise<void>;
  /** Deletes an uploaded font only if no card names it — one statement, so the check can't go stale. */
  deleteIfUnused(id: string): Promise<CardFontRow | null>;
  /** How many cards (any state) are written in each font. */
  usage(): Promise<Map<string, number>>;
}

export const cardFontRepository: CardFontRepository = {
  list: () => getDb().select().from(cardFonts),
  async get(id) {
    const [row] = await getDb().select().from(cardFonts).where(eq(cardFonts.id, id)).limit(1);
    return row ?? null;
  },
  async saveSettings(rows) {
    if (!rows.length) return;
    // An uploaded font's row always exists, so the insert only ever creates a shipped font's settings.
    for (const { id, category, enabled, position } of rows) {
      const changed = await getDb().update(cardFonts).set({ category, enabled, position }).where(eq(cardFonts.id, id)).returning({ id: cardFonts.id });
      if (!changed.length) {
        await getDb().insert(cardFonts).values({ id, category, enabled, position }).onConflictDoUpdate({ target: cardFonts.id, set: { category, enabled, position } });
      }
    }
  },
  async insertUploaded(row) {
    await getDb().insert(cardFonts).values(row);
  },
  async deleteIfUnused(id) {
    const used = getDb().select({ one: sql`1` }).from(messages).where(eq(messages.fontFamily, id));
    const [row] = await getDb()
      .delete(cardFonts)
      .where(and(eq(cardFonts.id, id), notExists(used)))
      .returning();
    return row ?? null;
  },
  async usage() {
    const rows = await getDb().select({ id: messages.fontFamily, cards: count() }).from(messages).groupBy(messages.fontFamily);
    return new Map(rows.map((row) => [row.id, row.cards]));
  },
};
