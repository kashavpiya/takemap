import test from "node:test";
import assert from "node:assert/strict";
import { appendRead } from "../src/retake.ts";
const source = new Float32Array(100).fill(0.3);
const speech = (text: string) =>
  text
    .split(" ")
    .map((text, i) => ({ text, start: i * 0.1, end: i * 0.1 + 0.09 }));
function add(text: string) {
  return appendRead(
    source,
    speech("first line"),
    new Float32Array(100).fill(0.5),
    speech(text),
    2,
    "The streets are empty and quiet",
    100,
  );
}
test("append only selected line with absolute timestamps and preserve original", () => {
  const r = add("first line the streets are empty and quiet")!;
  assert.deepEqual(r.audio.slice(0, 100), source);
  assert.equal(r.audio[130], 0.5);
  assert.equal(r.segment.firstWord, 2);
  assert.deepEqual(
    r.segment.exact.map((t) => [t.line, t.start]),
    [[2, 1.5]],
  );
  assert.equal(r.words[2].start, 1.3);
});
test("do not combine unrelated reads or accept uncertain wording automatically", () => {
  assert.equal(add("first line"), null);
  const r = add("the streets are empty but quiet")!;
  assert.equal(r.segment.exact.length, 0);
  assert.equal(r.segment.possible[0].line, 2);
});
