import test from "node:test";
import assert from "node:assert/strict";
import { getLanguage, LANGUAGES, modelUrl } from "../src/languages.ts";
import { match } from "../src/match.ts";
import { compare } from "../src/comparison.ts";

test("language registry resolves local and Hugging Face model URLs", () => {
  assert.equal(getLanguage(undefined).code, "en");
  assert.equal(getLanguage("unknown").code, "en");
  assert.equal(modelUrl(getLanguage("en")), "/models/en-ru-uk.tzf.gz");
  assert.equal(modelUrl(getLanguage("ru")), "/models/en-ru-uk.tzf.gz");
  assert.equal(
    modelUrl(getLanguage("fr")),
    "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/fr-de.tzf.gz",
  );
  assert.ok(LANGUAGES.every((l) => l.code && l.label && l.model.endsWith(".tzf.gz")));
});

test("match and compare preserve accented and non-Latin Unicode scripts", () => {
  const esLines = ["El café está listo.", "Mañana será un buen día."];
  const esWords = [
    { text: "el", start: 0, end: 0.2 },
    { text: "café", start: 0.25, end: 0.6 },
    { text: "está", start: 0.65, end: 0.9 },
    { text: "listo", start: 0.95, end: 1.2 },
  ];
  assert.equal(match(esLines, esWords).length, 1);
  assert.equal(match(esLines, esWords)[0].line, 0);

  const [left, right] = compare("Привет, мир!", "привет друг");
  assert.equal(left[0].changed, false);
  assert.equal(left[1].changed, true);
  assert.equal(right[1].changed, true);

  const hiLines = ["नमस्ते दुनिया"];
  const hiWords = [
    { text: "नमस्ते", start: 0, end: 0.5 },
    { text: "दुनिया", start: 0.6, end: 1.0 },
  ];
  assert.equal(match(hiLines, hiWords).length, 1);
});
