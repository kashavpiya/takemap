export async function readScript(file: File) {
  if (!/\.(txt|md|markdown)$/i.test(file.name))
    throw Error("Choose a .txt or .md script.");
  if (file.size > 1024 * 1024) throw Error("Choose a script under 1 MB.");
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(
    await file.arrayBuffer(),
  );
  if (raw.includes("\0")) throw Error("Save your script as UTF-8 text.");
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
