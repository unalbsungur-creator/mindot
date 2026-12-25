import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { getPublicMessageById, getTile } from "@/features/board/repository";
import { memoryRepository } from "@/features/memories/repository";
import { getSavedCards } from "@/features/profile/repository";
import { listReportsClosedByDeletion, reportRepository } from "@/features/reports/repository";
import { tokenRepository } from "@/features/tokens/repository";
import { deleteOwnCard } from "./deletion";
import { messageRepository } from "./repository";

// Deleting one's own card against real PostgreSQL. `npm run test:db:card-delete`
// (throwaway Docker Postgres in TOKEN_TEST_DATABASE_URL); skipped without one.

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

describe("deleting your own card on PostgreSQL", { skip: TEST_URL ? false : "TOKEN_TEST_DATABASE_URL is not set" }, () => {
  let sql: ReturnType<typeof postgres>;
  const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
  let tile = 100;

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

  async function user(role = "user") {
    const id = uid("user");
    await sql`insert into users (id, email, role, name, public_wall_enabled) values (${id}, ${`${id}@example.test`}, ${role}, 'Writer', true)`;
    return id;
  }

  async function card(authorId: string, status = "approved") {
    const id = uid("message");
    tile += 1;
    await sql`
      insert into messages (id, content, author_id, author_name, is_anonymous, template_id, language, status, tile_x, tile_y, position_x, position_y, rotation)
      values (${id}, 'a findable thought', ${authorId}, 'Writer', false, 'classic-yellow', 'tr', ${status}, ${tile}, 0, 0.5, 0.5, 0)`;
    return { id, tileX: tile };
  }

  const row = async (id: string) => (await sql`select * from messages where id = ${id}`)[0];

  it("refuses anyone but the author and changes nothing", async () => {
    const owner = await user();
    const stranger = await user();
    const { id } = await card(owner);
    assert.deepEqual(await deleteOwnCard(id, stranger), { status: "not-found" });
    assert.equal((await row(id)).content, "a findable thought");
  });

  it("removes a card in any state entirely when nothing needs it", async () => {
    const owner = await user();
    for (const status of ["approved", "pending", "rejected", "archived"]) {
      const { id } = await card(owner, status);
      assert.equal((await deleteOwnCard(id, owner)).status, "deleted", status);
      assert.equal(await row(id), undefined, status);
    }
  });

  it("takes it off the wall, search, personal wall, share page and other people's saved list", async () => {
    const owner = await user();
    const saver = await user();
    const { id, tileX } = await card(owner);
    await messageRepository.like(id, { userId: saver });
    await memoryRepository.findOrCreatePersonalPdf(saver, id);
    assert.equal((await getSavedCards(saver)).length, 1);

    await deleteOwnCard(id, owner);

    assert.equal(await getPublicMessageById(id), null);
    assert.equal((await getTile(tileX, 0)).messages.length, 0);
    assert.ok(!(await messageRepository.searchApproved({ keyword: "findable", limit: 50 })).some((m) => m.id === id));
    assert.ok(!(await messageRepository.listPublicByAuthor(owner)).some((m) => m.id === id));
    assert.ok(!(await messageRepository.listByAuthor(owner)).some((m) => m.id === id));
    assert.deepEqual(await getSavedCards(saver), []);
  });

  it("leaves Tokens alone and keeps the unlock record with no card link", async () => {
    const owner = await user();
    const admin = await user("admin");
    const { id } = await card(owner);
    await tokenRepository.grantByAdmin({ userId: owner, amount: 3, adminId: admin, idempotencyKey: uid("grant"), note: null });
    const project = await memoryRepository.findOrCreatePersonalPdf(owner, id);
    await tokenRepository.consumeForMemoryPdfUnlock({ userId: owner, memoryProjectId: project.id });
    const ledger = () => sql`select id, amount from token_ledger where user_id = ${owner} order by id`;
    const before = await ledger();
    assert.equal(await tokenRepository.getBalance(owner), 2);

    await deleteOwnCard(id, owner);

    assert.equal(await tokenRepository.getBalance(owner), 2);
    assert.deepEqual(await ledger(), before);
    assert.equal((await sql`select message_id from memory_projects where id = ${project.id}`)[0].message_id, null);
    assert.equal((await sql`select count(*)::int as n from memory_pdf_unlocks where memory_project_id = ${project.id}`)[0].n, 1);
  });

  it("keeps a reported card as an empty, ownerless row and closes the report", async () => {
    const owner = await user();
    const admin = await user("admin");
    const { id } = await card(owner);
    const report = await reportRepository.create({
      messageId: id,
      reporterId: null,
      anonymousReporterId: uid("anon"),
      reason: "spam",
      details: "it says: a findable thought, by Writer",
    });

    await deleteOwnCard(id, owner);

    const kept = await row(id);
    assert.equal(kept.content, "");
    assert.equal(kept.author_name, "anonymous");
    assert.notEqual(kept.author_id, owner);
    assert.equal(kept.tile_x, null);
    const tombstone = (await sql`select name, image, deleted_at from users where id = ${kept.author_id}`)[0];
    assert.ok(tombstone.deleted_at && tombstone.name === null && tombstone.image === null);
    const closed = (await sql`select status, reviewed_by, details from message_reports where id = ${report!.id}`)[0];
    assert.deepEqual({ ...closed }, { status: "resolved", reviewed_by: null, details: null });
    assert.ok((await listReportsClosedByDeletion()).some((entry) => entry.id === report!.id));
    assert.equal(await messageRepository.restore(id, admin), null, "an admin can't bring it back");
    assert.ok(!(await messageRepository.listArchived()).some((m) => m.id === id));
    assert.deepEqual(await deleteOwnCard(id, kept.author_id), { status: "not-found" });
  });
});
