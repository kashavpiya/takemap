import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultTitle,
  deleteSessionById,
  LEGACY_SESSION_KEY,
  loadInitialSession,
  loadSessionSnapshot,
  renameSessionById,
  saveSessionSnapshot,
  sessionKey,
  type KVStore,
  type SessionMeta,
} from "../src/sessions.ts";

function memoryKV(): KVStore & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    async get<T>(key: string) {
      return map.get(key) as T | undefined;
    },
    async set(key: string, value: unknown) {
      map.set(key, value);
    },
    async del(key: string) {
      map.delete(key);
    },
  };
}

test("defaultTitle derives clean session labels from script text", () => {
  assert.equal(defaultTitle("  \nThe sun is rising.\nNext line"), "The sun is rising");
  assert.equal(defaultTitle("   "), "Untitled session");
  assert.ok(defaultTitle("A".repeat(80)).length <= 42);
});

test("migrate legacy single-slot session into multi-session store", async () => {
  const kv = memoryKV();
  await kv.set(LEGACY_SESSION_KEY, {
    script: "Line one.\nLine two.",
    samples: new Float32Array(16000),
  });
  const loaded = await loadInitialSession(
    () => ({ durationSec: 1, matched: 2, totalLines: 2 }),
    kv,
  );
  assert.ok(loaded.activeId);
  assert.equal(loaded.snapshot?.script, "Line one.\nLine two.");
  assert.equal(loaded.index.items.length, 1);
  assert.equal(loaded.index.items[0].title, "Line one");
  assert.equal(await kv.get(LEGACY_SESSION_KEY), undefined);
  assert.ok(await kv.get(sessionKey(loaded.activeId)));
});

test("save, switch, rename and delete multiple sessions cleanly", async () => {
  const kv = memoryKV();
  const s1: SessionMeta = {
    id: "a",
    title: "Intro read",
    updatedAt: 100,
    durationSec: 12,
    matched: 4,
    totalLines: 4,
  };
  const s2: SessionMeta = {
    id: "b",
    title: "Rain script",
    updatedAt: 200,
    durationSec: 40,
    matched: 5,
    totalLines: 5,
  };

  await saveSessionSnapshot(s1, { script: "One." }, kv);
  let idx = await saveSessionSnapshot(s2, { script: "Two." }, kv);
  assert.deepEqual(
    idx.items.map((x) => x.id),
    ["b", "a"],
  );
  assert.equal(idx.activeId, "b");

  const switched = await loadSessionSnapshot<{ script: string }>("a", kv);
  assert.equal(switched.snapshot?.script, "One.");
  assert.equal(switched.index.activeId, "a");

  idx = await renameSessionById("a", "  Trailer VO  ", kv);
  assert.equal(idx.items.find((x) => x.id === "a")?.title, "Trailer VO");
  // Empty rename is ignored.
  idx = await renameSessionById("a", "   ", kv);
  assert.equal(idx.items.find((x) => x.id === "a")?.title, "Trailer VO");

  idx = await deleteSessionById("a", kv);
  assert.deepEqual(
    idx.items.map((x) => x.id),
    ["b"],
  );
  assert.equal(idx.activeId, "b");
  assert.equal(await kv.get(sessionKey("a")), undefined);
});
