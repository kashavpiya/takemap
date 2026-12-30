import { test } from "node:test";
import assert from "node:assert/strict";
import { match } from "../src/match.ts";
function run(text: string, lines = ["Open the door.", "Hello world"]) {
  return match(
    lines,
    text.split(" ").map((text, i) => ({ text, start: i, end: i + 0.5 })),
  ).map((t) => t.line);
}
test("reordered lines, false starts and retakes", () =>
  assert.deepEqual(
    run("hello World! Open the Open the door open the door"),
    [1, 0, 0],
  ));
test("silence and paraphrases", () => {
  assert.deepEqual(run(""), []);
  assert.deepEqual(run("open a door"), []);
});
test("duplicate lines remain unassigned", () =>
  assert.deepEqual(run("hi", ["hi", "Hi!"]), []));
test("prefer a longer phrase", () =>
  assert.deepEqual(run("hello world", ["hello", "hello world"]), [1]));
