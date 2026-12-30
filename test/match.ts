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
import { suggest } from "../src/match.ts";
function review(
  text: string,
  lines = ["Somewhere a window opens", "The sun is rising over the mountains"],
) {
  const words = text
    .split(" ")
    .map((text, i) => ({ text, start: i, end: i + 0.5 }));
  return suggest(lines, words, match(lines, words));
}
test("merged words are reviewable without stealing an exact take", () => {
  assert.deepEqual(
    review("somewherenda opens Somewhere a window opens").map((t) => t.text),
    ["somewherenda opens"],
  );
});
test("false starts and exact takes do not become suggestions", () =>
  assert.deepEqual(
    review("The sun is riding the sun is rising over the mountains"),
    [],
  ));
test("ambiguous wording stays unassigned", () =>
  assert.deepEqual(
    review("the mat is clean", ["the cat is clean", "the bat is clean"]),
    [],
  ));
