import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const dir = mkdtempSync(tmpdir() + "/tm-varied-");
const scriptLines = [
  "Before the first drop touches the pavement, the air begins to change.",
  "Many people recognize that familiar earthy scent moments before a storm arrives.",
  "Scientists call this scent petrichor, a word coined from Greek roots.",
  "In nineteen sixty four, Isabel Bear and Richard Thomas published a landmark paper about it.",
  "They noticed that dry rocks and soil absorb aromatic oils during warm weather.",
  "When rain lands on the ground, those oils lift into the air as tiny aerosols.",
  "Another major ingredient comes from soil bacteria known as Streptomyces.",
  "These microscopic organisms produce a compound called geosmin as part of their normal cycle.",
  "Humans are remarkably sensitive to geosmin, even at extremely low concentrations.",
  "Some researchers suggest this sensitivity once helped people find fresh water after drought.",
  "Meanwhile, high above the street, lightning plays a separate role in the storm.",
  "Electrical discharges split oxygen molecules, creating small amounts of ozone.",
  "Downdrafts carry that crisp, metallic odor down toward the ground ahead of the rain.",
  "Light showers usually release more trapped particles than a sudden heavy downpour.",
  "Porous surfaces like clay and concrete trap tiny bubbles beneath every falling droplet.",
  "As each bubble rises and bursts, it launches a fine mist upward.",
  "Wind then spreads that mist across parks, sidewalks, and open windows.",
  "Cities often smell slightly different from forests after the same passing cloud.",
  "Pavement holds heat longer, changing how quickly moisture evaporates back into the sky.",
  "Underneath the trees, damp leaves and decaying wood add richer botanical notes.",
  "Within minutes, the sharper smell fades as water seals the soil surface.",
  "What remains is cool air, darker stone, and the quiet sound of dripping eaves.",
  "Next time thunder rolls across the horizon, pause near the doorway and breathe in.",
  "You are smelling chemistry, biology, and weather converging in a single moment.",
];

// Deliberately skip lines 7 (index 6) and 18 (index 17), retake lines 3 (index 2) and 14 (index 13),
// include a false start before line 10 (index 9), and swap lines 19 and 20 (indices 18 and 19).
const readOrder = [
  scriptLines[0],
  scriptLines[1],
  scriptLines[2],
  scriptLines[2],
  scriptLines[3],
  scriptLines[4],
  scriptLines[5],
  // index 6 skipped
  scriptLines[7],
  scriptLines[8],
  "Some researchers suggest this sensitivity",
  scriptLines[9],
  scriptLines[10],
  scriptLines[11],
  scriptLines[12],
  scriptLines[13],
  scriptLines[13],
  scriptLines[14],
  scriptLines[15],
  scriptLines[16],
  // index 17 skipped
  scriptLines[19],
  scriptLines[18],
  scriptLines[20],
  scriptLines[21],
  scriptLines[22],
  scriptLines[23],
];

const b = await chromium.launch({ channel: "chrome" });
try {
  const scriptPath = dir + "/rain-script.txt";
  writeFileSync(scriptPath, scriptLines.join("\n"));
  execFileSync("say", ["-o", dir + "/speech.aiff", readOrder.join(" ")]);
  execFileSync("afconvert", [
    dir + "/speech.aiff",
    dir + "/speech.wav",
    "-f",
    "WAVE",
    "-d",
    "LEI16@16000",
  ]);
  const p = await b.newPage({ viewport: { width: 1120, height: 900 } });
  await p.goto(process.env.STUDIO_URL ?? "http://localhost:5179");
  await p.getByText("Start recording").waitFor();

  await p.locator('input[accept*=".txt"]').setInputFiles(scriptPath);
  await p.getByRole("button", { name: "Done", exact: true }).click();
  await p.getByText("24 lines matched").waitFor({ timeout: 1000 }).catch(() => {});

  const start = Date.now();
  await p.locator("input[accept*=audio]").setInputFiles(dir + "/speech.wav");
  await p.getByText("Saved in this browser").waitFor({ timeout: 240000 });
  const elapsedMs = Date.now() - start;

  const statuses = await p.locator(".readline span").allTextContents();
  const transcript = (await p.locator(".transcript p").textContent()) ?? "";
  const duration = await p.locator(".transport small").last().innerText();

  const skippedClean = [6, 17].map((i) => ({
    line: i + 1,
    status: statuses[i],
  }));
  const retakes = [2, 13].map((i) => ({
    line: i + 1,
    status: statuses[i],
  }));
  const exactMatched = statuses.filter((s) => /\b\d+\s+takes?\b/.test(s)).length;
  const reviewNeeded = statuses.filter((s) => s === "Review take").length;
  const unmatched = statuses.filter((s) => s === "Check line").length;
  const terms = {
    petrichor: /petrichor/i.test(transcript),
    geosmin: /geosmin/i.test(transcript),
    isabelBear: /isabel bear/i.test(transcript),
    richardThomas: /richard thomas/i.test(transcript),
  };

  console.log(
    JSON.stringify(
      {
        duration,
        elapsedMs,
        exactMatched,
        reviewNeeded,
        unmatched,
        skippedClean,
        retakes,
        terms,
      },
      null,
      2,
    ),
  );

  // Zero skipped lines marked as confirmed takes.
  for (const s of skippedClean) {
    assert.ok(
      !/\b\d+\s+takes?\b/.test(s.status),
      `Skipped line ${s.line} was falsely matched: ${s.status}`,
    );
  }
  assert.ok(
    exactMatched + reviewNeeded >= 18,
    `Expected >= 18 matched or reviewable lines, got ${exactMatched + reviewNeeded}`,
  );
  assert.ok(terms.geosmin, "Expected context biasing to preserve 'geosmin'");
  assert.ok(terms.petrichor, "Expected context biasing to preserve 'petrichor'");

  if (process.env.SCREENSHOT_PATH) {
    await p.getByLabel("Select line 3", { exact: true }).click();
    await p.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
  }

  await p.reload();
  await p.getByText("Saved in this browser").waitFor();
  assert.deepEqual(await p.locator(".readline span").allTextContents(), statuses);
} finally {
  await b.close();
  rmSync(dir, { recursive: true });
}
