import test from "node:test";
import assert from "node:assert/strict";
import { compare } from "../src/comparison.ts";
test("align changes and omissions without punctuation noise", () => {
  assert.deepEqual(
    compare("The sun over the mountains.", "the song over mountains").map(
      (row) => row.filter((x) => x.changed).map((x) => x.word),
    ),
    [["sun", "the"], ["song"]],
  );
});
