import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countDeletedSubmissions, recordDeletedSubmission } from "./deletedSubmissions";

const NOW = new Date("2026-12-25T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

function fakeKv() {
  const store = new Map<string, string>();
  return { store, get: async (key: string) => store.get(key) ?? null, put: async (key: string, value: string) => void store.set(key, value) };
}

describe("deleted cards still count against the submission limit", () => {
  it("counts the ones submitted inside the window, per account", async () => {
    const kv = fakeKv();
    await recordDeletedSubmission(kv, "a", ago(1), 10, NOW);
    await recordDeletedSubmission(kv, "a", ago(9), 10, NOW);
    assert.equal(await countDeletedSubmissions(kv, "a", 10, NOW), 2);
    assert.equal(await countDeletedSubmissions(kv, "b", 10, NOW), 0);
    assert.equal(await countDeletedSubmissions(kv, "a", 10, new Date(NOW.getTime() + 5 * 60_000)), 1);
  });

  it("stores nothing for an older card, and does nothing without KV", async () => {
    const kv = fakeKv();
    await recordDeletedSubmission(kv, "a", ago(60), 10, NOW);
    assert.equal(kv.store.size, 0);
    await recordDeletedSubmission(null, "a", ago(1), 10, NOW);
    assert.equal(await countDeletedSubmissions(null, "a", 10, NOW), 0);
  });
});
