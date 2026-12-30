import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(tmpdir() + "/tm-ui-");
const b = await chromium.launch({ channel: "chrome" });
try {
  execFileSync("say", [
    "-o",
    dir + "/s.aiff",
    readFileSync("sample-script.txt", "utf8").replace(
      "Somewhere",
      "The streets are empty and quiet. Somewhere",
    ),
  ]);
  execFileSync("afconvert", [
    dir + "/s.aiff",
    dir + "/s.wav",
    "-f",
    "WAVE",
    "-d",
    "LEI16@16000",
  ]);
  const p = await b.newPage();
  p.setDefaultTimeout(9000);
  await p.goto(process.env.STUDIO_URL ?? "http://localhost:5173");
  await p.locator("input[accept*=audio]").setInputFiles(dir + "/s.wav");
  await p.getByText("Saved in this browser").waitFor();
  await p.getByLabel("Select line 2", { exact: true }).click();
  for (const width of [1280, 807, 390]) {
    await p.setViewportSize({ width, height: 840 });
    await p.screenshot({
      path: dir + "/studio-" + width + ".png",
      fullPage: true,
    });
    if (process.env.SNAPSHOTS)
      execFileSync("cp", [
        dir + "/studio-" + width + ".png",
        process.env.SNAPSHOTS,
      ]);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.getByLabel("Play mix from line 2").click();
  await p.waitForFunction(
    () => document.querySelector('[aria-label="Seek audio"]').valueAsNumber > 1,
  );
  await p.getByText("Pause", { exact: true }).click();
  await p.getByText("Resume", { exact: true }).click();
  await p.keyboard.press("Escape");
  await p.getByText("Play all", { exact: true }).click();
  await p.getByLabel("Seek audio").press("End");
  await p.getByText("Play all", { exact: true }).waitFor();
  await p.locator("h1").click();
  await p.keyboard.press("m");
  await p.getByText("Stop mix").waitFor();
  await p.keyboard.press("Space");
  await p.getByText("Resume", { exact: true }).waitFor();
} finally {
  await b.close();
  rmSync(dir, { recursive: true });
}
