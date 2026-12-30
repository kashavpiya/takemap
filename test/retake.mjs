import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(tmpdir() + "/takemap-");
execFileSync("say", [
  "-o",
  dir + "/read.aiff",
  "The sun is rising over the mountains. The streets are empty and quiet. The streets are empty and quiet. A new day has begun.",
]);
execFileSync("afconvert", [
  dir + "/read.aiff",
  dir + "/read.wav",
  "-f",
  "WAVE",
  "-d",
  "LEI16@16000",
]);
const b = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--use-file-for-fake-audio-capture=" + dir + "/read.wav%noloop",
  ],
});
try {
  const context = await b.newContext();
  let p = await context.newPage();
  p.setDefaultTimeout(6000);
  await p.goto(process.env.STUDIO_URL ?? "http://localhost:5173");
  await p.getByText("Import script").waitFor();
  const script = p.locator('input[accept*=".txt"]');
  await script.setInputFiles({
    name: "blank.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(" "),
  });
  await p.getByText(/This script is empty/).waitFor();
  await p.getByText("A new day has begun.").waitFor();
  await script.setInputFiles("sample-paragraph.txt");
  assert.equal(
    (await p.getByRole("textbox").inputValue()).split("\n").length,
    4,
  );
  await p.getByText("Undo import").click();
  await script.setInputFiles("sample-script.txt");
  await p.getByRole("button", { name: "Done", exact: true }).click();
  await p.locator('input[accept*="audio"]').setInputFiles(dir + "/read.wav");
  const saved = p.getByText("Saved in this browser");
  await saved.waitFor();
  await p.getByLabel("Select line 2", { exact: true }).click();
  const second = p.getByLabel("Prefer line 2 take 2");
  await second.click();
  await p.getByLabel("Retake line 1").click();
  await p.getByText("Stop retake").waitFor();
  await p.waitForTimeout(3000);
  await p.getByText("Stop retake").click();
  await saved.waitFor();
  await p.getByLabel("Prefer line 1 take 2").click();
  await saved.waitFor();
  await p.reload();
  await saved.waitFor();
  await p.getByLabel("Select line 2", { exact: true }).click();
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  await p.getByLabel("Select line 1", { exact: true }).click();
  assert.equal(
    await p.getByLabel("Prefer line 1 take 2").getAttribute("aria-pressed"),
    "true",
  );
  assert.deepEqual(await p.locator(".readline span").allTextContents(), [
    "2 takes",
    "2 takes",
    "Check line",
    "1 take",
  ]);
  await p.getByLabel("Retake line 3").click();
  await p.getByText("Cancel", { exact: true }).click();
  await saved.waitFor();
  assert.deepEqual(await p.locator(".readline span").allTextContents(), [
    "2 takes",
    "2 takes",
    "Check line",
    "1 take",
  ]);
} finally {
  await b.close();
  rmSync(dir, { recursive: true });
}
