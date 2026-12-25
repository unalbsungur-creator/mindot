import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recordTracePurge, scheduleTracePurge, TRACE_PURGE_FLAG_KEY, tracePurgeCronTick } from "./tracePurge";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-25T12:00:00Z");
const after = (days: number) => new Date(NOW.getTime() + days * DAY);

function fakeKv() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (key: string) => store.get(key) ?? null,
    put: async (key: string, value: string) => void store.set(key, value),
    delete: async (key: string) => void store.delete(key),
  };
}

describe("purging the deleted-card trail", () => {
  it("never calls the database without a trace or before the 90 days are over", async () => {
    const kv = fakeKv();
    let runs = 0;
    const tick = (now: Date) => tracePurgeCronTick({ kv, now, invoke: async () => (runs++, true) });
    assert.equal(await tick(NOW), "no-flag");
    await scheduleTracePurge(kv, NOW);
    await scheduleTracePurge(kv, after(10));
    assert.equal(await tick(after(89)), "not-due");
    assert.equal(runs, 0);
    assert.equal(await tick(after(90)), "invoked");
    assert.equal(runs, 1);
  });

  it("runs at most once a day, even when the run fails", async () => {
    const kv = fakeKv();
    await scheduleTracePurge(kv, after(-91));
    assert.equal(await tracePurgeCronTick({ kv, now: NOW, invoke: async () => false }), "invoke-failed");
    assert.equal(await tracePurgeCronTick({ kv, now: after(0.5), invoke: async () => true }), "not-due");
    assert.equal(await tracePurgeCronTick({ kv, now: after(1), invoke: async () => true }), "invoked");
  });

  it("schedules the next expiry after a run, and drops the flag when nothing is left", async () => {
    const kv = fakeKv();
    const due = () => JSON.parse(kv.store.get(TRACE_PURGE_FLAG_KEY)!).dueAt;
    await recordTracePurge(kv, after(-80), NOW);
    assert.equal(due(), after(10).toISOString());
    await recordTracePurge(kv, after(-90), NOW);
    assert.equal(due(), after(1).toISOString(), "never sooner than a day");
    await recordTracePurge(kv, null, NOW);
    assert.equal(kv.store.size, 0);
  });
});
