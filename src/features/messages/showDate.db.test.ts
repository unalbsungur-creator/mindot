import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { CONTENT_CONSENT_VERSION } from "./consent";
import { messageRepository } from "./repository";

// "Show the date" (migration 0032) against real PostgreSQL: a card written
// before the migration stays dated, every later card starts undated, and only
// its author can change that on a published card. Run through
// `npm run test:db:show-date` (throwaway Docker Postgres).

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

describe("messages.show_date on PostgreSQL", { skip: TEST_URL ? false : "TOKEN_TEST_DATABASE_URL is not set" }, () => {
  let sql: ReturnType<typeof postgres>;
  let previous: string;
  const author = `user-${crypto.randomUUID()}`;
  const other = `user-${crypto.randomUUID()}`;
  const oldCard = `msg-${crypto.randomUUID()}`;
  const columnExists = async () =>
    (await sql`select 1 from information_schema.columns where table_name = 'messages' and column_name = 'show_date'`).length > 0;

  before(async () => {
    delete process.env.APP_ENV;
    process.env.DATABASE_URL = TEST_URL!;
    sql = postgres(TEST_URL!, { max: 2, onnotice: () => {} });
    // Stop just before 0032, write a card as the old code would, then migrate.
    previous = mkdtempSync(join(tmpdir(), "mindot-pre-0032-"));
    cpSync("drizzle", previous, { recursive: true });
    const journalPath = join(previous, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf-8")) as { entries: { idx: number }[] };
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.filter((entry) => entry.idx < 32) }));
    await migrate(drizzle(sql), { migrationsFolder: previous });
    assert.equal(await columnExists(), false);
    for (const id of [author, other]) await sql`insert into users (id, email, role, name) values (${id}, ${`${id}@example.test`}, 'user', 'Test Person')`;
    await sql`
      insert into messages (id, content, author_id, author_name, language, template_id, status, updated_at)
      values (${oldCard}, 'Eski bir not.', ${author}, 'Test Person', 'tr', 'standard-classic', 'approved', '2026-01-02T03:04:05Z')
    `;
    await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
  });

  after(async () => {
    if (previous) rmSync(previous, { recursive: true, force: true });
    await sql?.end({ timeout: 5 });
    await (globalThis as { mindotSql?: ReturnType<typeof postgres> }).mindotSql?.end({ timeout: 5 });
  });

  it("keeps an existing card dated, without touching it", async () => {
    const card = await messageRepository.getById(oldCard);
    assert.equal(card?.showDate, true);
    assert.equal(card?.updatedAt, "2026-01-02T03:04:05.000Z");
  });

  it("starts every later card undated (NOT NULL DEFAULT false)", async () => {
    const id = `msg-${crypto.randomUUID()}`;
    await sql`insert into messages (id, content, author_id, author_name, language, template_id) values (${id}, 'Yeni.', ${author}, 'T', 'tr', 'standard-classic')`;
    assert.equal((await messageRepository.getById(id))?.showDate, false);
    await assert.rejects(sql`update messages set show_date = null where id = ${id}`);
  });

  it("stores the writer's choice", async () => {
    const created = await messageRepository.create({
      content: "Tarihli.", authorId: author, authorName: "T", isAnonymous: false, language: "tr", templateId: "standard-classic",
      fontFamily: "modern", textAlign: "auto", showDate: true, isQuote: false, quoteAuthor: null, invitationId: null,
      aiModerationStatus: null, aiModerationProvider: null, aiModerationCategories: [], aiModerationReason: null,
      aiModerationConfidence: null, aiModeratedAt: null, consentAccepted: true, consentVersion: CONTENT_CONSENT_VERSION,
    });
    assert.equal(created.showDate, true);
  });

  it("lets only the author change it, and only on a published card", async () => {
    assert.equal(await messageRepository.setShowDate(oldCard, other, false), null);
    assert.equal((await messageRepository.setShowDate(oldCard, author, false))?.showDate, false);
    await sql`update messages set status = 'archived' where id = ${oldCard}`;
    assert.equal(await messageRepository.setShowDate(oldCard, author, true), null);
  });
});
