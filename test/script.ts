import { readScript } from "../src/script.ts";
import test from "node:test";
import assert from "node:assert/strict";
test("normalize text rows and common markdown", async () => {
  assert.equal(
    await readScript(new File(["\uFEFFOne\r\n\r\n Two "], "read.txt")),
    "One\nTwo",
  );
  assert.equal(
    await readScript(
      new File(["# Intro\n- **Read** this\n1. [Link](url)"], "read.md"),
    ),
    "Intro\nRead this\nLink",
  );
});
test("reject empty, unsupported and binary scripts", async () => {
  for (const file of [
    new File([" "], "a.txt"),
    new File(["bad"], "a.pdf"),
    new File(["\0"], "a.md"),
  ])
    await assert.rejects(readScript(file));
});
