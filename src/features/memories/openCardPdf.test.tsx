import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

// "Create PDF / Image": opening a card makes (or reuses) its project and never
// touches Tokens; paying stays in unlockMemoryPdf, at 1 Token per project.
// Mocked dependencies only. Run with module mocks: npm run test:memories

let session: { user: { id: string } } | null;
let unlockOwner: string | null;
const calls = { ensured: [] as string[], consumed: [] as unknown[] };

let actions: typeof import("./actions");

before(async () => {
  mock.module("@/features/auth/auth", { namedExports: { auth: async () => session, signIn: async () => {}, signOut: async () => {} } });
  mock.module("@/features/board/repository", {
    namedExports: { getPublicMessageById: async (id: string) => (id === "public" ? { id } : null) },
  });
  mock.module("@/features/memories/repository", {
    namedExports: {
      memoryRepository: {
        findOrCreatePersonalPdf: async (userId: string, messageId: string) => {
          calls.ensured.push(`${userId}:${messageId}`);
          return { id: "project-1", createdBy: userId, messageId, outputType: "personal_pdf", frameTemplateId: null };
        },
        getById: async () => ({ id: "project-1", createdBy: "user-1", messageId: "public", outputType: "personal_pdf", frameTemplateId: null }),
      },
      memoryPdfUnlockRepository: { getByProjectId: async () => (unlockOwner ? { userId: unlockOwner } : null) },
      digitalAccessCodeRepository: {},
      physicalOrderRepository: {},
    },
  });
  mock.module("@/features/tokens/repository", {
    namedExports: {
      tokenRepository: {
        getBalance: async () => 3,
        consumeForMemoryPdfUnlock: async (input: unknown) => (calls.consumed.push(input), { status: "newly_unlocked", balance: 2 }),
      },
    },
  });
  actions = await import("./actions");
});

beforeEach(() => {
  session = { user: { id: "user-1" } };
  unlockOwner = null;
  calls.ensured = [];
  calls.consumed = [];
});

describe("openCardPdf", () => {
  it("needs a signed-in user and a public card, and creates nothing otherwise", async () => {
    session = null;
    assert.deepEqual(await actions.openCardPdf("public"), { ok: false, error: "auth-required" });
    session = { user: { id: "user-1" } };
    assert.deepEqual(await actions.openCardPdf("pending"), { ok: false, error: "message-not-eligible" });
    assert.deepEqual(calls.ensured, []);
  });

  it("returns the session user's project and spends nothing", async () => {
    assert.deepEqual(await actions.openCardPdf("public"), { ok: true, data: { projectId: "project-1", unlocked: false, balance: 3 } });
    assert.deepEqual(calls.ensured, ["user-1:public"]);
    assert.deepEqual(calls.consumed, []);
  });

  it("reports an existing unlock, only when it is this user's", async () => {
    unlockOwner = "user-1";
    assert.equal((await actions.openCardPdf("public")).data?.unlocked, true);
    unlockOwner = "someone-else";
    assert.equal((await actions.openCardPdf("public")).data?.unlocked, false);
  });
});

describe("the Token rule is unchanged", () => {
  it("unlocking is still the one spend, and an unlocked project is never charged again", async () => {
    const first = await actions.unlockMemoryPdf("project-1");
    assert.equal(first.data?.status, "newly_unlocked");
    assert.deepEqual(calls.consumed, [{ userId: "user-1", memoryProjectId: "project-1" }]);
    unlockOwner = "user-1";
    const again = await actions.unlockMemoryPdf("project-1");
    assert.equal(again.data?.status, "already_unlocked");
    assert.equal(calls.consumed.length, 1);
  });
});
