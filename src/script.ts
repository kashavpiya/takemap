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
  return lines.join("\n");
}
