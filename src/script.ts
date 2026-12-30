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
export async function readScript(file: File) {
  if (!/\.(txt|md|markdown|json|docx)$/i.test(file.name))
    throw Error("Choose a .txt, .md, .json, or .docx script.");
  const isDocx = /\.docx$/i.test(file.name);
  if (file.size > (isDocx ? MAX_DOC_BYTES : MAX_TEXT_BYTES))
    throw Error(
      isDocx ? "Choose a Word document under 5 MB." : "Choose a script under 1 MB.",
    );
  if (isDocx) return readDocx(file);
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
