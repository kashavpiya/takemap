export type Word = { text: string; start: number; end: number };
export type Take = { line: number; start: number; end: number; text: string };
const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .match(/[a-z0-9]+/g) ?? [];
export function match(lines: string[], words: Word[]) {
  const scripts = lines.map(tokens);
  const heard = words.flatMap((w) =>
    tokens(w.text).map((token) => ({ ...w, token })),
  );
  const takes: Take[] = [];
  for (let i = 0; i < heard.length;) {
    const hits = scripts
      .map((s, line) => ({ line, s }))
      .filter(
        ({ s }) =>
          s.length &&
          s.every(
            (t, j) =>
              heard[i + j]?.token === t &&
              (!j || heard[i + j].start - heard[i + j - 1].end < 2),
          ),
      )
      .sort((a, b) => b.s.length - a.s.length);
    if (!hits.length) {
      i++;
      continue;
    }
    const { line, s } = hits[0];
    if (hits[1]?.s.length !== s.length)
      takes.push({
        line,
        start: heard[i].start,
        end: heard[i + s.length - 1].end,
        text: s.join(" "),
      });
    i += s.length;
  }
  return takes;
}
