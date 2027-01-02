import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { encodeLineByLine } from "@/features/notes/lib/lineText";
import { messageRepository } from "./repository";

// A pending design change and the changes applied without review (migration
// 0034) against real PostgreSQL. Run through `npm run test:db:card-design`
// (throwaway Docker Postgres).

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
const OWN = { isQuote: false, quoteAuthor: null } as const;

describe("design changes on PostgreSQL", { skip: TEST_URL ? false : "TOKEN_TEST_DATABASE_URL is not set" }, () => {
  let sql: ReturnType<typeof postgres>;
  const author = `user-${crypto.randomUUID()}`;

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

  async function published(templateId: string, content: string, position: { x: number; y: number; tile?: number }) {
    const id = `msg-${crypto.randomUUID()}`;
    await sql`
      insert into messages (id, content, author_id, author_name, language, template_id, status, tile_x, tile_y, position_x, position_y, rotation)
      values (${id}, ${content}, ${author}, 'T', 'tr', ${templateId}, 'approved', ${position.tile ?? 40}, 40, ${position.x}, ${position.y}, 0)
    `;
    return id;
  }

  it("keeps the live design until the revision is approved, and drops it on rejection", async () => {
    const id = await published("polaroid", "Eski.", { x: 0.1, y: 0.1, tile: 10 });
    await messageRepository.submitRevision(id, author, "Yeni.", OWN, "mindot-mint");
    let card = await messageRepository.getById(id);
    assert.deepEqual([card?.templateId, card?.pendingTemplateId], ["polaroid", "mindot-mint"]);
    await messageRepository.rejectRevision(id, author, null);
    card = await messageRepository.getById(id);
    assert.deepEqual([card?.templateId, card?.pendingTemplateId, card?.content], ["polaroid", null, "Eski."]);

    await messageRepository.submitRevision(id, author, "Yeni.", OWN, "mindot-mint");
    card = await messageRepository.approveRevision(id, author);
    assert.deepEqual([card?.templateId, card?.pendingTemplateId, card?.content], ["mindot-mint", null, "Yeni."]);
  });

  it("keeps the design of a revision that proposes none", async () => {
    const id = await published("kraft-tag", "Eski.", { x: 0.1, y: 0.1, tile: 11 });
    await messageRepository.submitRevision(id, author, "Yeni.", OWN);
    assert.equal((await messageRepository.approveRevision(id, author))?.templateId, "kraft-tag");
  });

  it("leaves a card that still fits where it was, and moves only one that now overlaps", async () => {
    const free = await published("mindot-yellow", "Bir.", { x: 0.3, y: 0.3, tile: 20 });
    await messageRepository.submitRevision(free, author, "Bir.", OWN, "mindot-yellow-portrait");
    const stayed = await messageRepository.approveRevision(free, author);
    assert.deepEqual([stayed?.tileX, stayed?.positionX, stayed?.positionY], [20, 0.3, 0.3]);

    // Two squares 210px apart vertically: clear of each other, but not once one is 4:5.
    const top = await published("mindot-yellow", "Üst.", { x: 0.3, y: 0.1, tile: 30 });
    const bottom = await published("mindot-yellow", "Alt.", { x: 0.3, y: 0.1 + 232 / 720, tile: 30 });
    await messageRepository.submitRevision(top, author, "Üst.", OWN, "mindot-yellow-portrait");
    const moved = await messageRepository.approveRevision(top, author);
    assert.ok(moved?.tileX !== 30 || moved.positionX !== 0.3 || moved.positionY !== 0.1, "the taller card was not moved");
    const other = await messageRepository.getById(bottom);
    assert.deepEqual([other?.tileX, other?.positionX], [30, 0.3]);
  });

  it("applies an alignment change at once, only to the author's card as it still is", async () => {
    const from = encodeLineByLine(["Bir", "İki"]);
    const to = encodeLineByLine(["Bir", "İki"], ["right"]);
    const id = await published("mindot-sky", from, { x: 0.1, y: 0.1, tile: 50 });
    assert.equal(await messageRepository.setLineAligns(id, "someone-else", from, to), null);
    assert.equal(await messageRepository.setLineAligns(id, author, "stale", to), null);
    assert.equal((await messageRepository.setLineAligns(id, author, from, to))?.content, to);
    assert.equal((await messageRepository.setTextAlign(id, author, "left"))?.textAlign, "left");
    assert.equal(await messageRepository.setTextAlign(id, "someone-else", "right"), null);
    await messageRepository.submitRevision(id, author, "Üç.", OWN);
    assert.equal(await messageRepository.setLineAligns(id, author, to, from), null, "never under a pending revision");
  });

  it("reads a changed text's language on approval, and keeps a moderator's for the same text", async () => {
    const id = await published("polaroid", "Her şey güzel olacak.", { x: 0.1, y: 0.1, tile: 60 });
    await messageRepository.submitRevision(id, author, "Alles wird gut und die Welt ist schön.", OWN);
    assert.equal((await messageRepository.getById(id))?.language, "tr", "a proposal changes nothing yet");
    assert.equal((await messageRepository.approveRevision(id, author))?.language, "de");

    assert.equal((await messageRepository.setLanguage(id, "fr"))?.language, "fr");
    // A design-only revision leaves the words, and so the moderator's choice.
    await messageRepository.submitRevision(id, author, "Alles wird gut und die Welt ist schön.", OWN, "mindot-mint");
    assert.equal((await messageRepository.approveRevision(id, author))?.language, "fr");
    assert.equal(await messageRepository.setLanguage("missing", "en"), null);
  });
});
