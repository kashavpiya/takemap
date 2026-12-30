import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const dir = mkdtempSync(tmpdir() + "/tm-long-");
const lines = [
  "The sun is rising over the mountains.",
  "The streets are empty and quiet.",
  "Somewhere, a window opens.",
  "A new day has begun.",
];
const b = await chromium.launch({ channel: "chrome" });
try {
  execFileSync("say", [
    "-o",
    dir + "/speech.aiff",
    Array(45).fill(lines.join(" ")).join(" "),
  ]);
  execFileSync("afconvert", [
    dir + "/speech.aiff",
    dir + "/speech.wav",
    "-f",
    "WAVE",
    "-d",
    "LEI16@16000",
  ]);
  const p = await b.newPage();
  await p.goto(process.env.STUDIO_URL ?? "http://localhost:5173");
  await p.getByText("Start recording").waitFor();
  const start = Date.now();
  await p.locator("input[accept*=audio]").setInputFiles(dir + "/speech.wav");
  await p.getByText("Saved in this browser").waitFor({ timeout: 240000 });
  const total = async () =>
    (await p.locator(".readline span").allTextContents()).reduce(
      (n, x) => n + (parseInt(x) || 0),
      0,
    );
  const count = await total();
  console.log({
    duration: await p.locator(".deck b").first().innerText(),
    count,
    ms: Date.now() - start,
  });
  assert.ok(count > 100);
  await p.reload();
  await p.getByText("Saved in this browser").waitFor();
  assert.equal(await total(), count);
} finally {
  await b.close();
  rmSync(dir, { recursive: true });
}
