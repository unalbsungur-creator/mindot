import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

// The "Delete" Server Action: the account is the session's, and the caches
// that could still show the card are dropped. Mocked dependencies only.
// Run with module mocks: npm run test:memories

let session: { user: { id: string } } | null;
const calls = { deleted: [] as string[][], keys: [] as string[] };

let actions: typeof import("./actions");

before(async () => {
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("@/features/auth/auth", { namedExports: { auth: async () => session, signIn: async () => {}, signOut: async () => {} } });
  mock.module("@/features/messages/deletion", {
    namedExports: {
      deleteOwnCard: async (messageId: string, userId: string) => {
        calls.deleted.push([messageId, userId]);
        if (messageId === "ordered") return { status: "order-in-progress" };
        return messageId === "mine" ? { status: "deleted", tileX: 2, tileY: 3, submittedAt: new Date(0), tracedAt: null } : { status: "not-found" };
      },
    },
  });
  const kv = await import("@/lib/kvCache");
  mock.module("@/lib/kvCache", {
    namedExports: { ...kv, getCacheKv: () => null, invalidateKvCache: async (keys: string[]) => void calls.keys.push(...keys) },
  });
  actions = await import("./actions");
});

beforeEach(() => {
  session = { user: { id: "user-1" } };
  calls.deleted = [];
  calls.keys = [];
});

describe("deleteMyCard", () => {
  it("does nothing when signed out", async () => {
    session = null;
    assert.deepEqual(await actions.deleteMyCard("mine"), { ok: false, error: "auth-required" });
    assert.deepEqual(calls.deleted, []);
  });

  it("deletes only as the session's account, and drops the homepage and tile caches", async () => {
    assert.deepEqual(await actions.deleteMyCard("mine"), { ok: true });
    assert.deepEqual(calls.deleted, [["mine", "user-1"]]);
    assert.deepEqual(calls.keys, ["cache:home:v1", "cache:tile:v1:2:3"]);
  });

  it("passes on the refusal for an unfinished order", async () => {
    assert.deepEqual(await actions.deleteMyCard("ordered"), { ok: false, error: "order-in-progress" });
    assert.deepEqual(calls.keys, []);
  });

  it("answers the same for someone else's card and a missing one", async () => {
    assert.deepEqual(await actions.deleteMyCard("theirs"), { ok: false, error: "not-found" });
    assert.deepEqual(calls.keys, []);
  });
});
