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
test("split paragraphs within rows while preserving titles, decimals and dialogue", async () => {
  const text =
    "Dr. Jones paid $3.50. “Really?” she asked. Yes!\nA deliberate break\nAnother phrase";
  assert.equal(
    await readScript(new File([text], "test.txt")),
    "Dr. Jones paid $3.50.\n“Really?” she asked.\nYes!\nA deliberate break\nAnother phrase",
  );
  assert.equal(
    await readScript(
      new File(["- **Hello!** Are you ready? I am."], "test.md"),
    ),
    "Hello!\nAre you ready?\nI am.",
  );
});
test("import JSON scripts from Take Map exports, arrays and text fields", async () => {
  assert.equal(
    await readScript(
      new File(
        [JSON.stringify({ lines: [" First line. Second line. ", " ", "End."], takes: [] })],
        "take-map.json",
      ),
    ),
    "First line.\nSecond line.\nEnd.",
  );
  assert.equal(
    await readScript(new File([JSON.stringify(["One.", "Two."])], "list.json")),
    "One.\nTwo.",
  );
  assert.equal(
    await readScript(
      new File([JSON.stringify({ script: "Line one.\nLine two." })], "s.json"),
    ),
    "Line one.\nLine two.",
  );
  assert.equal(
    await readScript(
      new File([JSON.stringify({ text: "Hello. World!" })], "t.json"),
    ),
    "Hello.\nWorld!",
  );
  for (const body of [
    "{bad",
    "[]",
    JSON.stringify({ lines: [1, 2] }),
    JSON.stringify({ other: "nope" }),
    JSON.stringify({ lines: ["  "] }),
    "\"plain string\"",
  ])
    await assert.rejects(readScript(new File([body], "bad.json")));
});
