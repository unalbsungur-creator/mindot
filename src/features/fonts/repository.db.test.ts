import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { cardFontRepository } from "./server/repository";

// Card fonts (migration 0035) against real PostgreSQL. Run through
// `npm run test:db:card-fonts` (throwaway Docker Postgres).

function localTestUrl(): string | null {
  const raw = process.env.TOKEN_TEST_DATABASE_URL;
  if (!raw) return null;
  const url = new URL(raw);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/mindot_token_test") {
    throw new Error("TOKEN_TEST_DATABASE_URL must point at the local mindot_token_test database");
  }
  return raw;
}

const TEST_URL = localTestUrl();

describe("card_fonts on PostgreSQL", { skip: TEST_URL ? false : "TOKEN_TEST_DATABASE_URL is not set" }, () => {
  let sql: ReturnType<typeof postgres>;
  const author = `user-${crypto.randomUUID()}`;
  const uploaded = (id: string) => ({
    id, category: "hand", enabled: true, position: 10, name: "Deneme", sourceNote: null, advances: "500", sizeFactor: 1,
    lineHeight: 1.375, namePath: "M0 0", nameViewBox: "0 0 1 1", engineKey: `fonts/${id}.ttf`, webKey: `fonts/${id}.woff2`,
  });

  before(async () => {
    delete process.env.APP_ENV;
    process.env.DATABASE_URL = TEST_URL!;
    sql = postgres(TEST_URL!, { max: 2, onnotice: () => {} });
    await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
    await sql`insert into users (id, email, role, name) values (${author}, ${`${author}@example.test`}, 'user', 'Test Person')`;
  });

  after(async () => {
    await sql?.end({ timeout: 5 });
    await (globalThis as { mindotSql?: ReturnType<typeof postgres> }).mindotSql?.end({ timeout: 5 });
  });

  it("deletes a font only while no card is written in it", async () => {
    await cardFontRepository.insertUploaded(uploaded("u-used"));
    await cardFontRepository.insertUploaded(uploaded("u-free"));
    const card = `msg-${crypto.randomUUID()}`;
    await sql`insert into messages (id, content, author_id, author_name, language, template_id, font_family) values (${card}, 'Not.', ${author}, 'T', 'tr', 'standard-classic', 'u-used')`;
    assert.equal(await cardFontRepository.deleteIfUnused("u-used"), null);
    assert.equal((await cardFontRepository.deleteIfUnused("u-free"))?.engineKey, "fonts/u-free.ttf");
    assert.equal((await cardFontRepository.usage()).get("u-used"), 1);
    assert.ok(await cardFontRepository.get("u-used"));
  });

  it("creates a shipped font's settings on first change and updates them after", async () => {
    await cardFontRepository.saveSettings([{ id: "lora", category: "elegant", enabled: false, position: 20 }]);
    await cardFontRepository.saveSettings([{ id: "lora", category: "modern", enabled: true, position: 30 }]);
    const row = await cardFontRepository.get("lora");
    assert.deepEqual([row?.category, row?.enabled, row?.position, row?.name], ["modern", true, 30, null]);
  });

  it("refuses an unknown category and a half-described upload", async () => {
    await assert.rejects(cardFontRepository.saveSettings([{ id: "nunito", category: "comic" as never, enabled: true, position: 1 }]));
    await assert.rejects(sql`insert into card_fonts (id, category) values ('u-half', 'hand')`);
  });
});
