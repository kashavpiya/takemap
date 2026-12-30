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
  p.on("pageerror", console.error);
  await p.goto(process.env.STUDIO_URL ?? "http://localhost:5173");
  if (process.env.REVIEW_TEST) {
    await p.getByText("Edit script").click();
    const script = p.getByRole("textbox");
    await script.fill((await script.inputValue()).replace("rising", "shining"));
    await p.getByRole("button", { name: "Done", exact: true }).click();
  }
  if (process.env.MIX_TEST) {
    await p.getByText("Edit script").click();
    const box = p.getByRole("textbox");
    await box.fill(
      (await box.inputValue()).replace("Somewhere, a window opens.\n", ""),
    );
    await p.getByRole("button", { name: "Done", exact: true }).click();
  }
  await p.getByText("Start recording").click();
  await p
    .getByText("Stop recording", { exact: true })
    .waitFor({ timeout: 5000 });
  await p.waitForTimeout(8500);
  await p.getByText("Stop recording", { exact: true }).click();
  await p
    .getByText("Files & reset", { exact: true })
    .waitFor({ timeout: 5000 });
  console.log(await p.locator("body").innerText());
  if (process.env.REVIEW_TEST) {
    const click = async (name) =>
      p.getByRole("button", { name, exact: true }).click({ timeout: 3000 });
    await p.getByText("2 of 4 lines matched").waitFor({ timeout: 2000 });

    await click("Listen");
    await click("Dismiss");
    await click("Undo");
    await click("Add take");
    await p.getByText("3 of 4 lines matched").waitFor();
    await click("Undo");
    await p.getByText("2 of 4 lines matched").waitFor();
    await click("Add take");
  }
  await p.getByLabel("Select line 2", { exact: true }).click();
  const stars = [1, 2].map((n) => p.getByLabel("Prefer line 2 take " + n));
  const auto = (await stars[0].getAttribute("aria-pressed")) === "true" ? 0 : 1;
  assert.equal(await p.getByText("Recommended", { exact: true }).count(), 1);
  await stars[1 - auto].click();
  assert.equal(await stars[1 - auto].getAttribute("aria-pressed"), "true");
  await p.getByText("Use recommendation").click();
  assert.equal(await stars[auto].getAttribute("aria-pressed"), "true");
  await stars[1].click();
  const download = p.waitForEvent("download");
  await p.locator(".more summary").click();
  await p.getByText("Session JSON").click();
  await p.locator(".more summary").click();
  await (await download).saveAs(dir + "/map.json");
  const { takes, preferred, recommended, ratings } = JSON.parse(
    readFileSync(dir + "/map.json", "utf8"),
  );
  assert.deepEqual(
    takes.map((t) => t.line),
    [0, 1, 1, process.env.MIX_TEST ? 2 : 3],
  );
  assert.deepEqual(recommended[1], takes[auto + 1]);
  assert.ok(ratings[auto + 1].score >= ratings[2 - auto].score);
  assert.deepEqual(preferred[1], takes[2]);
  assert.ok(takes.every((t) => t.end > t.start));
  await p.getByRole("button", { name: "Take 2", exact: true }).click();
  await p.waitForFunction(() => document.querySelector("aside .lucide-square"));
  await p.waitForFunction(
    () => !document.querySelector("aside .lucide-square"),
  );
  await p.getByText("Saved in this browser").waitFor();
  const address = p.url();
  await p.close();
  p = await context.newPage();
  await p.goto(address);
  await p.getByLabel("Select line 2", { exact: true }).click();
  await p.getByText("Saved in this browser").waitFor();
  assert.equal(
    await p.getByLabel("Prefer line 2 take 2").getAttribute("aria-pressed"),
    "true",
  );
  if (process.env.REVIEW_TEST) {
    await p.getByLabel("Select line 1", { exact: true }).click();
    assert.match(await p.locator(".candidate").textContent(), /Added/);
  }
  const mix = p.getByText("Export mix WAV");
  if (process.env.MIX_TEST) {
    assert.ok(await p.getByLabel("Shorten long pauses").isVisible());
    assert.ok(await p.getByLabel("Between lines").isVisible());
    await p.getByLabel("Shorten long pauses").check();
    await p.getByLabel("Between lines").selectOption("400");
    await p.getByText("Saved in this browser").waitFor();
    await p.reload();
    await p.getByText("Saved in this browser").waitFor();
    assert.ok(await p.getByLabel("Shorten long pauses").isVisible());
    assert.ok(await p.getByLabel("Between lines").isVisible());
    assert.ok(await p.getByLabel("Shorten long pauses").isChecked());
    assert.equal(await p.getByLabel("Between lines").inputValue(), "400");
    await p.getByText("Preview mix", { exact: true }).click();
    await p.getByText("Stop mix", { exact: true }).click();
    const rendered = p.waitForEvent("download");
    await mix.click();
    await (await rendered).saveAs(dir + "/mix.wav");
    const size = readFileSync(dir + "/mix.wav").length;
    assert.ok(size > 4 * 32000 && size < 7 * 32000);
  } else assert.ok(await mix.isDisabled());
  await p.locator(".more summary").click();
  const wav = p.waitForEvent("download");
  await p.getByText("Original WAV", { exact: true }).click();
  await (await wav).saveAs(dir + "/out.wav");
  assert.equal(readFileSync(dir + "/out.wav").toString("ascii", 0, 4), "RIFF");
  p.once("dialog", (dialog) => dialog.accept());
  await p.getByTitle("Discard recording").click();
  await p.getByText("Start recording").waitFor();
  await p.reload();
  await p.getByText("Start recording").waitFor();
  const input = p.locator("input[accept*=audio]");
  await input.setInputFiles({
    name: "invalid.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("bad"),
  });
  await p.getByRole("alert").waitFor({ timeout: 3000 });
  await input.setInputFiles(dir + "/out.wav");
  await p.getByText("Saved in this browser").waitFor({ timeout: 15000 });
  await p.getByText("3 of 4 lines matched").waitFor({ timeout: 3000 });
  await p.reload();
  await p.getByText("Saved in this browser").waitFor({ timeout: 3000 });
  await p.getByLabel("Select line 2", { exact: true }).click();
  await p
    .getByRole("button", { name: "Take 2", exact: true })
    .click({ timeout: 3000 });
  await p.waitForFunction(() => document.querySelector("aside .lucide-square"));
} finally {
  await b.close();
  rmSync(dir, { recursive: true });
}
