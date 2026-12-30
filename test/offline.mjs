import { chromium } from "playwright";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const port = Number(process.env.PREVIEW_PORT ?? 4174);
const origin = `http://127.0.0.1:${port}`;
const dir = mkdtempSync(tmpdir() + "/tm-offline-");

const server = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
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
  throw Error("Preview server did not start in time.");
}

const b = await chromium.launch({ channel: "chrome" });
try {
  await waitForServer();

  const lines = [
    "The sun is rising over the mountains.",
    "The streets are empty and quiet.",
    "Somewhere, a window opens.",
    "A new day has begun.",
  ];
  execFileSync("say", ["-o", dir + "/speech.aiff", lines.join(" ")]);
  execFileSync("afconvert", [
    dir + "/speech.aiff",
    dir + "/speech.wav",
    "-f",
    "WAVE",
    "-d",
    "LEI16@16000",
  ]);

  const context = await b.newContext();
  const outbound = [];
  const page = await context.newPage();
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith("http") && !url.startsWith(origin)) outbound.push(url);
  });
  page.on("pageerror", (err) => console.error("PAGEERROR:", err.message));
  page.on("requestfailed", (req) =>
    console.error("REQFAILED:", req.url(), req.failure()?.errorText),
  );

  await page.goto(origin);
  await page.getByText("Start recording").waitFor();

  // Wait for service worker to activate and warm shell + TinyASR model caches.
  const cached = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.active) throw Error("Service worker not active");
    const keys = await caches.keys();
    const cache = await caches.open(keys.find((k) => k.startsWith("takemap-offline-")));
    const entries = await cache.keys();
    return entries.map((r) => new URL(r.url).pathname).sort();
  });

  for (const required of [
    "/",
    "/capture.js",
    "/engine.js",
    "/icon.svg",
    "/manifest.webmanifest",
    "/models/tinyasr.wasm",
    "/models/en-ru-uk.tzf.gz",
    "/models/silero_vad.onnx.gz",
  ]) {
    assert.ok(cached.includes(required), `Missing cached asset: ${required}`);
  }

  // Go completely offline, reload, and run a real audio import + transcription.
  await context.setOffline(true);
  await page.reload();
  await page.getByText("Start recording").waitFor();

  await page.locator("input[accept*=audio]").setInputFiles(dir + "/speech.wav");
  await page.getByText("Saved in this browser").waitFor({ timeout: 60000 });
  const matched = await page.locator(".metric").innerText();
  const statuses = await page.locator(".readline span").allTextContents();

  assert.equal(outbound.length, 0, `Unexpected outbound requests: ${outbound.join(", ")}`);
  assert.ok(
    statuses.some((s) => /\b1 take\b/.test(s)),
    `Expected matched takes offline, got: ${JSON.stringify(statuses)}`,
  );

  console.log(
    JSON.stringify({ outbound: outbound.length, cachedCount: cached.length, matched, statuses }, null, 2),
  );
} finally {
  await b.close();
  server.kill("SIGTERM");
  rmSync(dir, { recursive: true });
}
