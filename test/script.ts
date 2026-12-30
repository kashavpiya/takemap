import { strToU8, zipSync } from "fflate";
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
test("import DOCX paragraphs, breaks, entities and skip deleted text", async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:r><w:t>Intro &amp; setup.</w:t><w:tab/><w:t>Second sentence.</w:t></w:r></w:p>
        <w:p><w:del><w:r><w:delText>Old draft</w:delText></w:r></w:del><w:r><w:t>Keep &amp;lt;this&amp;gt;.</w:t><w:br/><w:t>&#8220;Ready?&#8221; she asked.</w:t></w:r></w:p>
        <w:p><w:r><w:t>   </w:t></w:r></w:p>
      </w:body>
    </w:document>`;
  const bytes = zipSync({
    "word/document.xml": strToU8(xml),
    "word/styles.xml": strToU8("<unused/>"),
  });
  assert.equal(
    await readScript(new File([bytes], "script.docx")),
    "Intro & setup.\nSecond sentence.\nKeep &lt;this&gt;.\n“Ready?” she asked.",
  );
  await assert.rejects(
    readScript(new File(["not a zip"], "broken.docx")),
  );
  await assert.rejects(
    readScript(new File([zipSync({ "other.xml": strToU8("x") })], "missing.docx")),
  );
  await assert.rejects(
    readScript(
      new File(
        [zipSync({ "word/document.xml": strToU8("<w:document><w:body><w:p/></w:body></w:document>") })],
        "empty.docx",
      ),
    ),
  );
});
