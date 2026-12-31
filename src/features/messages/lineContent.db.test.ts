import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { CONTENT_CONSENT_VERSION } from "./consent";
import { messageRepository } from "./repository";

// "Write line by line" (notes/lib/lineText.ts) against real PostgreSQL: the U+2028
// separators survive a write and a read, and the keyword search matches a phrase
// that runs across two lines. Run through `npm run test:db:line-content`.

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

describe("line-by-line text on PostgreSQL", { skip: TEST_URL ? false : "TOKEN_TEST_DATABASE_URL is not set" }, () => {
  let sql: ReturnType<typeof postgres>;

  before(async () => {
    delete process.env.APP_ENV;
    process.env.DATABASE_URL = TEST_URL!;
    sql = postgres(TEST_URL!, { max: 2, onnotice: () => {} });
    await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
  });

  after(async () => {
    await sql?.end({ timeout: 5 });
    await (globalThis as { mindotSql?: ReturnType<typeof postgres> }).mindotSql?.end({ timeout: 5 });
  });

  it("stores the separators and finds a phrase across lines", async () => {
    const author = `user-${crypto.randomUUID()}`;
    await sql`insert into users (id, email, role, name) values (${author}, ${`${author}@example.test`}, 'user', 'Test Person')`;
    for (const content of ["Akışına bırakmak\u2028gerekir satırlı", "Akışına bırakmak\n\ngerekir düz", "\u2028Akışına bırakmak gerekir tek", "\u2064Akışına bırakmak\u2028\u2063gerekir hizalı"]) {
      const created = await messageRepository.create({
        content,
        authorId: author,
        authorName: "Test Person",
        isAnonymous: false,
        language: "tr",
        templateId: "classic-yellow",
        fontFamily: "modern",
        isQuote: false,
        quoteAuthor: null,
        textAlign: "auto",
        showDate: false,
        invitationId: null,
        aiModerationStatus: "review",
        aiModerationProvider: "test",
        aiModerationCategories: [],
        aiModerationReason: "test",
        aiModerationConfidence: null,
        aiModeratedAt: new Date().toISOString(),
        consentAccepted: true,
        consentVersion: CONTENT_CONSENT_VERSION,
      });
      assert.equal((await messageRepository.getById(created.id))?.content, content);
    }
    const found = await messageRepository.listByAuthor(author, { keyword: "bırakmak gerekir" });
    assert.equal(found.length, 4);
  });
});
