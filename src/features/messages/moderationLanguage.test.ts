import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";

// The moderator's language change (moderation-actions.ts): who may, what is
// accepted, and what is refreshed. Run through `npm run test:moderation-language`.

let admin: { id: string } | null = null;
const stored: [string, string][] = [];
const paths: string[] = [];
const cacheKeys: string[][] = [];

let setMessageLanguage: typeof import("./moderation-actions").setMessageLanguage;

describe("setMessageLanguage", () => {
  before(async () => {
    mock.module("next/cache", { namedExports: { revalidatePath: (path: string) => paths.push(path) } });
    mock.module("@/features/auth/requireAdmin", { namedExports: { requireAdmin: async () => admin } });
    mock.module("@/features/notifications/events", { namedExports: { notifyMessageApproved: async () => {}, notifyMessageRejected: async () => {} } });
    mock.module("@/lib/kvCache", {
      namedExports: { HOME_CACHE_KEY: "home", tileCacheKey: (x: number, y: number) => `tile:${x},${y}`, invalidateKvCache: async (keys: string[]) => void cacheKeys.push(keys) },
    });
    mock.module("@/features/messages/repository", {
      namedExports: {
        messageRepository: {
          setLanguage: async (id: string, language: string) => {
            if (id !== "card") return null;
            stored.push([id, language]);
            return { id, language, status: "approved", tileX: 1, tileY: 2 };
          },
        },
      },
    });
    ({ setMessageLanguage } = await import("./moderation-actions"));
  });

  it("is refused to anyone but an admin, before anything is written", async () => {
    admin = null;
    assert.deepEqual(await setMessageLanguage("card", "de"), { ok: false, error: "unauthorized" });
    assert.deepEqual([stored, paths, cacheKeys], [[], [], []]);
  });

  it("takes only a language the site has", async () => {
    admin = { id: "admin" };
    assert.deepEqual(await setMessageLanguage("card", "it"), { ok: false, error: "invalid-language" });
    assert.deepEqual(await setMessageLanguage("missing", "de"), { ok: false, error: "not-found" });
    assert.deepEqual(stored, []);
  });

  it("saves the language and refreshes what the public sees", async () => {
    admin = { id: "admin" };
    const result = await setMessageLanguage("card", "de");
    assert.equal(result.ok && result.message.language, "de");
    assert.deepEqual(stored, [["card", "de"]]);
    assert.deepEqual(cacheKeys, [["home", "tile:1,2"]]);
    assert.deepEqual(paths, ["/admin/moderation", "/board", "/"]);
  });
});
