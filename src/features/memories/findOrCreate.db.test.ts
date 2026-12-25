import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { memoryRepository } from "./repository";

// The automatic project behind "Create PDF / Image" against real PostgreSQL:
// one per user and card even under concurrent clicks, an unlocked one reused,
// and no Token movement. `npm run test:db:card-pdf` (throwaway Docker
// Postgres in TOKEN_TEST_DATABASE_URL); skipped without one.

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

describe("card PDF project on PostgreSQL", { skip: TEST_URL ? false : "TOKEN_TEST_DATABASE_URL is not set" }, () => {
  let sql: ReturnType<typeof postgres>;
  const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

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

  async function seed(): Promise<{ userId: string; messageId: string }> {
    const userId = uid("user");
    const messageId = uid("message");
    await sql`insert into users (id, email, role, name) values (${userId}, ${`${userId}@example.test`}, 'user', 'Writer')`;
    await sql`
      insert into messages (id, content, author_id, author_name, is_anonymous, template_id, language, status)
      values (${messageId}, 'a thought', ${userId}, 'anonymous', true, 'classic-yellow', 'tr', 'approved')`;
    return { userId, messageId };
  }

  const count = async (userId: string) => (await sql`select count(*)::int as n from memory_projects where created_by = ${userId}`)[0].n;

  it("makes exactly one project when the button is pressed many times at once", async () => {
    const { userId, messageId } = await seed();
    const projects = await Promise.all(Array.from({ length: 8 }, () => memoryRepository.findOrCreatePersonalPdf(userId, messageId)));
    assert.equal(new Set(projects.map((project) => project.id)).size, 1);
    assert.equal(await count(userId), 1);
    assert.equal(projects[0].outputType, "personal_pdf");
    assert.equal(projects[0].captureMode, "note_only");
    assert.equal(projects[0].frameTemplateId, null);
  });

  it("spends and records no Token", async () => {
    const { userId, messageId } = await seed();
    await memoryRepository.findOrCreatePersonalPdf(userId, messageId);
    assert.equal((await sql`select count(*)::int as n from token_ledger where user_id = ${userId}`)[0].n, 0);
    assert.equal((await sql`select count(*)::int as n from memory_pdf_unlocks where user_id = ${userId}`)[0].n, 0);
  });

  it("reuses the unlocked project among older duplicates", async () => {
    const { userId, messageId } = await seed();
    const paid = uid("project");
    await sql`
      insert into memory_projects (id, message_id, created_by, capture_mode, output_type, created_at)
      values (${paid}, ${messageId}, ${userId}, 'note_only', 'personal_pdf', '2026-01-01'),
             (${uid("project")}, ${messageId}, ${userId}, 'note_only', 'personal_pdf', '2026-02-01')`;
    await sql`insert into memory_pdf_unlocks (id, memory_project_id, user_id, source) values (${uid("unlock")}, ${paid}, ${userId}, 'admin')`;
    assert.equal((await memoryRepository.findOrCreatePersonalPdf(userId, messageId)).id, paid);
    assert.equal(await count(userId), 2);
  });
});
