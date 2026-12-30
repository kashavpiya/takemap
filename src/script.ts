import { strFromU8, unzipSync } from "fflate";
const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_DOC_BYTES = 5 * 1024 * 1024;
const MAX_DOC_XML_BYTES = 10 * 1024 * 1024;
const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
function decodeXml(text: string) {
  return text.replace(
    /&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi,
    (full, token: string) => {
      if (token[0] === "#") {
        const code =
          token[1] === "x" || token[1] === "X"
            ? Number.parseInt(token.slice(2), 16)
            : Number.parseInt(token.slice(1), 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : full;
      }
      return entities[token.toLowerCase()] ?? full;
    },
  );
}
function parseDocxXml(xml: string) {
  const rows: string[] = [];
  const paragraphs = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) ?? [];
  for (const rawParagraph of paragraphs) {
    const paragraph = rawParagraph.replace(
      /<w:del(?:\s[^>]*)?>[\s\S]*?<\/w:del>/g,
      "",
    );
    let buffer = "";
    const pattern =
      /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)(?:\s[^>]*)?\/>/g;
    for (const match of paragraph.matchAll(pattern)) {
      if (match[1] !== undefined) buffer += decodeXml(match[1]);
      else if (match[2] === "tab") buffer += " ";
      else buffer += "\n";
    }
    for (const line of buffer.split(/\r\n?|\n/)) {
      const trimmed = line.trim();
      if (trimmed) rows.push(trimmed);
    }
  }
  return rows;
}
async function readDocx(file: File) {
  let archive: Record<string, Uint8Array>;
  try {
    let oversized = false;
    archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter(entry) {
        if (entry.name !== "word/document.xml") return false;
        if (entry.originalSize > MAX_DOC_XML_BYTES) {
          oversized = true;
          return false;
        }
        return true;
      },
    });
    if (oversized) throw Error("Choose a smaller Word document.");
  } catch (e) {
    if (e instanceof Error && e.message === "Choose a smaller Word document.")
      throw e;
    throw Error("Could not read this Word document. Save it as a valid .docx file.");
  }
  const entry = archive["word/document.xml"];
  if (!entry)
    throw Error("Could not find document text in this .docx file.");
  const rows = parseDocxXml(strFromU8(entry));
  if (!rows.length)
    throw Error("This script is empty. Choose a file with text.");
  return splitScript(rows.join("\n"));
}
function parseJsonScript(raw: string) {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw Error("This JSON file is invalid.");
  }
  const toRows = (items: unknown[]) => {
    if (!items.every((item) => typeof item === "string"))
      throw Error("JSON script lines must all be text.");
    return items.map((item) => item.trim()).filter(Boolean);
  };
  let rows: string[];
  if (Array.isArray(data)) {
    rows = toRows(data);
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.lines)) rows = toRows(obj.lines);
    else if (typeof obj.script === "string")
      rows = obj.script
        .split(/\r\n?|\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    else if (typeof obj.text === "string")
      rows = obj.text
        .split(/\r\n?|\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    else
      throw Error(
        "JSON scripts must contain a lines array, a script string, or a list of strings.",
      );
  } else {
    throw Error(
      "JSON scripts must contain a lines array, a script string, or a list of strings.",
    );
  }
  if (!rows.length)
    throw Error("This script is empty. Choose a file with text.");
  return splitScript(rows.join("\n"));
}
const MAX_PDF_PAGES = 200;
const SENTENCE_END = /[.!?…]["”’)\]]*$/;
async function readPdf(file: File) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"
    );
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: true,
  });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy();
    if (e instanceof Error && e.name === "PasswordException")
      throw Error("This PDF is password-protected. Unlock it before importing.");
    throw Error("Could not read this PDF. Try a text-based, unlocked .pdf file.");
  }
  try {
    if (doc.numPages > MAX_PDF_PAGES)
      throw Error(`Choose a PDF with ${MAX_PDF_PAGES} pages or fewer.`);
    const rows: string[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      let current = "";
      let lastY: number | null = null;
      let lastHeight = 12;
      const pageLines: { text: string; gap: number }[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const text = item.str;
        const y: number | null =
          Array.isArray(item.transform) && typeof item.transform[5] === "number"
            ? item.transform[5]
            : lastY;
        const height =
          typeof item.height === "number" && item.height > 0
            ? item.height
            : lastHeight;
        const newLine =
          lastY !== null && y !== null && Math.abs(y - lastY) > 2;
        if (newLine && current.trim()) {
          const gap =
            lastY !== null && y !== null ? Math.abs(y - lastY) : lastHeight;
          pageLines.push({ text: current.trim(), gap });
          current = "";
        } else if (newLine) {
          current = "";
        }
        if (text) {
          current += current && !current.endsWith(" ") && !text.startsWith(" ") ? " " + text : text;
        }
        if (item.hasEOL && current.trim()) {
          pageLines.push({ text: current.trim(), gap: lastHeight });
          current = "";
          lastY = null;
        } else {
          lastY = y;
        }
        lastHeight = height;
      }
      if (current.trim()) pageLines.push({ text: current.trim(), gap: lastHeight });
      for (const line of pageLines) {
        const previous = rows.at(-1);
        const paragraphBreak =
          !previous ||
          line.gap > lastHeight * 1.5 ||
          SENTENCE_END.test(previous);
        if (paragraphBreak) rows.push(line.text);
        else rows[rows.length - 1] += " " + line.text;
      }
    }
    const cleaned = rows.map((r) => r.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (!cleaned.length)
      throw Error(
        "This PDF has no selectable text. Export it as text or OCR it first.",
      );
    return splitScript(cleaned.join("\n"));
  } finally {
    await task.destroy();
  }
}
export async function readScript(file: File) {
  if (!/\.(txt|md|markdown|json|docx|pdf)$/i.test(file.name))
    throw Error("Choose a .txt, .md, .json, .docx, or .pdf script.");
  const isDoc = /\.(docx|pdf)$/i.test(file.name);
  if (file.size > (isDoc ? MAX_DOC_BYTES : MAX_TEXT_BYTES))
    throw Error(
      isDoc ? "Choose a document under 5 MB." : "Choose a script under 1 MB.",
    );
  if (/\.docx$/i.test(file.name)) return readDocx(file);
  if (/\.pdf$/i.test(file.name)) return readPdf(file);
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(
    await file.arrayBuffer(),
  );
  if (raw.includes("\0")) throw Error("Save your script as UTF-8 text.");
  if (/\.json$/i.test(file.name)) return parseJsonScript(raw.replace(/^\uFEFF/, ""));
  const md = !/\.txt$/i.test(file.name);
  const lines = raw
    .split(/\r\n?|\n/)
    .map((s) => s.trim())
    .map((line) =>
      md
        ? line
            .replace(/^(?:#{1,6}|>|[-+*]|\d+[.)])\s+/, "")
            .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
            .replace(/(\*\*|__|`)(.+?)\1/g, "$2")
        : line,
    )
    .filter(Boolean);
  if (!lines.length)
    throw Error("This script is empty. Choose a file with text.");
  return splitScript(lines.join("\n"));
}
export function parseLines(text: string) {
  return text
    .split(/\r\n?|\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}
const normalizeLine = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
// Preserve manual star picks only for lines whose normalized text remains unique.
export function remapChoices(
  oldLines: string[],
  newLines: string[],
  choices: Record<number, number>,
) {
  const counts = (list: string[]) => {
    const map = new Map<string, number>();
    for (const line of list) {
      const key = normalizeLine(line);
      if (key) map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  };
  const oldCounts = counts(oldLines);
  const newCounts = counts(newLines);
  const newIndex = new Map<string, number>();
  newLines.forEach((line, i) => {
    const key = normalizeLine(line);
    if (key && newCounts.get(key) === 1) newIndex.set(key, i);
  });
  const next: Record<number, number> = {};
  for (const [rawIdx, start] of Object.entries(choices)) {
    const idx = Number(rawIdx);
    const key = normalizeLine(oldLines[idx] ?? "");
    if (!key || oldCounts.get(key) !== 1) continue;
    const target = newIndex.get(key);
    if (target !== undefined) next[target] = start;
  }
  return next;
}
// Split within existing rows so deliberate line breaks remain recording cues.
const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
export function splitScript(text: string) {
  return text
    .split(/\r\n?|\n/)
    .flatMap((row) => {
      const result: string[] = [];
      for (const { segment } of segmenter.segment(row)) {
        const sentence = segment.trim();
        if (!sentence) continue;
        const previous = result.at(-1) ?? "";
        const title = /\b(?:Mr|Mrs|Ms|Dr|Prof|Rev|Sr|Jr|St|e\.g|i\.e)\.$/i.test(
          previous,
        );
        const initial =
          /(?:^|\s)[A-Z]\.$/.test(previous) && /^[A-Z]/.test(sentence);
        const attribution =
          /[!?…\.]["”’]$/.test(previous) && /^[a-z]/.test(sentence);
        if (title || initial || attribution)
          result[result.length - 1] += " " + sentence;
        else result.push(sentence);
      }
      return result;
    })
    .join("\n");
}
