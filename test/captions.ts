import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCues,
  formatSrt,
  formatTimestamp,
  formatVtt,
} from "../src/captions.ts";

test("formatTimestamp rounds milliseconds safely across minute and hour rollovers", () => {
  assert.equal(formatTimestamp(0, ","), "00:00:00,000");
  assert.equal(formatTimestamp(-1.2, "."), "00:00:00.000");
  assert.equal(formatTimestamp(59.9999, ","), "00:01:00,000");
  assert.equal(formatTimestamp(3661.234, "."), "01:01:01.234");
});

test("buildCues, formatSrt and formatVtt match mix timeline order and gaps", () => {
  const lines = ["First line.", "Second line."];
  const timeline = [
    { start: 0, length: 2.1 },
    { start: 2.35, length: 1.8 },
  ];
  const cues = buildCues(lines, timeline);
  assert.equal(
    formatSrt(cues),
    [
      "1",
      "00:00:00,000 --> 00:00:02,100",
      "First line.",
      "",
      "2",
      "00:00:02,350 --> 00:00:04,150",
      "Second line.",
      "",
    ].join("\n"),
  );
  assert.equal(
    formatVtt(cues),
    [
      "WEBVTT",
      "",
      "1",
      "00:00:00.000 --> 00:00:02.100",
      "First line.",
      "",
      "2",
      "00:00:02.350 --> 00:00:04.150",
      "Second line.",
      "",
    ].join("\n"),
  );
  assert.equal(formatSrt([]), "");
  assert.equal(formatVtt([]), "WEBVTT\n");
});
