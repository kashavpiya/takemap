import { strToU8, zipSync } from "fflate";
import { readScript, remapChoices } from "../src/script.ts";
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
    new File(["bad"], "a.rtf"),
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
function buildTestPdf(commands: string) {
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${commands.length} >>\nstream\n${commands}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++)
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
test("import text-based PDFs and reject empty or corrupt PDFs", async () => {
  const stream = [
    "BT /F1 12 Tf 72 720 Td (The sun is rising) Tj ET",
    "BT /F1 12 Tf 72 706 Td (over the mountains. A new day begins.) Tj ET",
    "BT /F1 12 Tf 72 670 Td (Somewhere a window opens.) Tj ET",
  ].join("\n");
  assert.equal(
    await readScript(new File([buildTestPdf(stream)], "script.pdf")),
    "The sun is rising over the mountains.\nA new day begins.\nSomewhere a window opens.",
  );
  await assert.rejects(
    readScript(new File([buildTestPdf("")], "blank.pdf")),
  );
  await assert.rejects(
    readScript(new File(["not a pdf"], "broken.pdf")),
  );
});
test("remap star choices only for unique unchanged script lines", () => {
  const oldLines = [
    "First line.",
    "Second line.",
    "Repeated line.",
    "Repeated line.",
    "Third line.",
  ];
  const newLines = [
    "New intro.",
    "Third line!",
    "First line.",
    "Repeated line.",
    "Repeated line.",
  ];
  assert.deepEqual(
    remapChoices(oldLines, newLines, { 0: 1.2, 1: 3.4, 2: 5.6, 4: 7.8 }),
    { 2: 1.2, 1: 7.8 },
  );
});
