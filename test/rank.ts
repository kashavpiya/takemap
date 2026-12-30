import test from "node:test";
import assert from "node:assert/strict";
import { rank, recommend } from "../src/rank.ts";
const takes = [0, 1, 2].map((start) => ({
  start,
  end: start + 1,
  line: 0,
  text: "a b",
}));
const words = takes.flatMap(({ start }) => [
  { text: "a", start, end: start + 0.2 },
  { text: "b", start: start + 0.4, end: start + 1 },
]);
const audio = new Float32Array(300).fill(0.1);
test("select clear second read over clipped and quiet reads", () => {
  const scores = rank(
    takes,
    takes,
    words,
    audio.slice().fill(1, 0, 100).fill(0.001, 200),
    100,
  );
  assert.equal(recommend(takes, scores, 0), 1);
  assert.deepEqual(
    scores.map((r) => r.flags),
    [["near clipping"], [], ["low volume"]],
  );
});
test("keep earliest on a tie, penalize altered wording and ignore missing lines", () => {
  const scores = rank(takes, takes.slice(1), words, audio, 100);
  assert.equal(recommend(takes, scores, 0), 1);
  assert.equal(recommend(takes, scores, 1), -1);
});
test("detect internal pauses and unusually fast delivery", () => {
  const scores = rank(
    takes,
    takes,
    words
      .map((w, i) => (i === 1 ? { ...w, start: 0.95 } : w))
      .concat([{ text: "c", start: 2.9, end: 3 }]),
    audio,
    100,
  );
  assert.ok(scores[0].flags.includes("long pause"));
  assert.ok(scores[2].flags.includes("pace differs"));
});
