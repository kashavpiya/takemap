import { chromium } from "playwright";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const port = Number(process.env.PREVIEW_PORT ?? 4176);
const origin = process.env.STUDIO_URL ?? `http://127.0.0.1:${port}`;
const dir = mkdtempSync(tmpdir() + "/tm-sessions-");

const server = process.env.STUDIO_URL
  ? null
  : spawn(
      "npx",
      ["vite", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(origin);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw Error("Dev server did not start in time.");
}

const b = await chromium.launch({ channel: "chrome" });
try {
  await waitForServer();

  execFileSync("say", [
    "-o",
    dir + "/a.aiff",
    "The sun is rising over the mountains. The streets are empty and quiet.",
  ]);
  execFileSync("afconvert", [
    dir + "/a.aiff",
    dir + "/a.wav",
    "-f",
    "WAVE",
    "-d",
    "LEI16@16000",
  ]);
  execFileSync("say", [
    "-o",
    dir + "/b.aiff",
    "Somewhere, a window opens. A new day has begun.",
  ]);
  execFileSync("afconvert", [
    dir + "/b.aiff",
    dir + "/b.wav",
    "-f",
    "WAVE",
    "-d",
    "LEI16@16000",
  ]);

  const ctx = await b.newContext({ viewport: { width: 1120, height: 860 } });
  const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(origin);
  await p.getByText("Start recording").waitFor();

  // Session 1: import first recording
  await p.locator("input[accept*=audio]").setInputFiles(dir + "/a.wav");
  await p.getByText("Saved in this browser").waitFor({ timeout: 60000 });
  const s1Metric = await p.locator(".metric").innerText();
  assert.match(s1Metric, /[12] of 4 lines matched/);

  // Open Sessions, rename session 1
  await p.getByLabel("Saved sessions").click();
  await p.locator(".session-item").first().getByTitle("Rename").click();
  await p.getByLabel("Session name").fill("Mountain Take");
  await p.getByLabel("Save name").click();
  await p.getByText("Mountain Take").waitFor();

  // Create new session and import second recording
  await p.getByRole("button", { name: "New", exact: true }).click();
  await p.getByText("Start recording").waitFor();
  await p.locator("input[accept*=audio]").setInputFiles(dir + "/b.wav");
  await p.getByText("Saved in this browser").waitFor({ timeout: 60000 });

  // Open Sessions, confirm 2 sessions exist
  await p.getByLabel("Saved sessions").click();
  assert.equal(await p.locator(".session-item").count(), 2);
  if (process.env.SCREENSHOT_PATH) {
    await p.screenshot({ path: process.env.SCREENSHOT_PATH });
  }

  // Switch back to Mountain Take
  await p.getByText("Mountain Take").click();
  await p.getByText("Saved in this browser").waitFor();
  assert.equal(await p.locator(".metric").innerText(), s1Metric);

  // Reload and confirm Mountain Take stays active + both persist
  await p.reload();
  await p.getByText("Saved in this browser").waitFor();
  assert.equal(await p.locator(".metric").innerText(), s1Metric);
  await p.getByLabel("Saved sessions").click();
  assert.equal(await p.locator(".session-item").count(), 2);

  // Delete Mountain Take, confirm fallback to remaining session
  await p.getByLabel("Delete Mountain Take").click();
  await p.getByText("Saved in this browser").waitFor();
  assert.equal(await p.locator(".session-item").count(), 1);
  console.log(JSON.stringify({ s1Metric, sessionsAfterDelete: 1, ok: true }));
} finally {
  await b.close();
  server?.kill("SIGTERM");
  rmSync(dir, { recursive: true });
}
