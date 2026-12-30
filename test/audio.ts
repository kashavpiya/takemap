import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble, rate } from "../src/audio.ts";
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
