import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble, clipLength, rate } from "../src/audio.ts";
test("render in script order, exclude neighbors, fade edges and preserve source", () => {
  const source = new Float32Array(rate * 3)
    .fill(0.5, 0, rate)
    .fill(1, rate, rate * 2)
    .fill(-1, rate * 2);
  const w = [0, 1, 2].map((start) => ({ start, end: start + 1 }));
  const output = assemble(source, [w[2], w[0]], w);
  assert.equal(output.length, rate * 2.25);
  assert.equal(output[0], 0 * -1);
  assert.equal(output[100], -1);
  assert.ok(output.subarray(rate, rate * 1.25).every((x) => x === 0));
  assert.equal(output.at(-100), 0.5);
  assert.equal(source[0], 0.5);
  assert.throws(() => assemble(source, [undefined], w));
});
test("trim only quiet long internal pauses and keep the source", () => {
  const src = new Float32Array(rate * 2)
    .fill(0.2, 0, rate / 2)
    .fill(0.3, rate * 1.5);
  const words = [
    { start: 0, end: 0.5 },
    { start: 1.5, end: 2 },
  ];
  const take = [{ start: 0, end: 2 }];
  const before = src.slice();
  const out = assemble(src, take, words, true);
  assert.equal(out.length, rate * 1.32);
  assert.equal(clipLength(src, take[0], words, true), out.length);
  assert.equal(clipLength(src, take[0], words, false), src.length);
  assert.throws(() => clipLength(src, undefined, words));
  assert.equal(out.at(-200), src.at(-200));
  assert.deepEqual(src, before);
  src.fill(0.1, rate, rate + 200);
  assert.equal(assemble(src, take, words, true).length, src.length);
});
test("preserve short pauses, vary spacing only between clips", () => {
  const src = new Float32Array(rate * 2);
  const w = [
    { start: 0, end: 0.8 },
    { start: 1.2, end: 2 },
  ];
  const t = { start: 0, end: 2 };
  assert.equal(assemble(src, [t, t], w, true, 500).length, rate * 4.5);
});
