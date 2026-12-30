export type Word = { text: string; start: number; end: number };
export type Take = { line: number; start: number; end: number; text: string };
const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, "")
    .match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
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

// Compare joined text so a recognizer merging several words can still yield a suggestion.
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(
        Math.min(
          row[j] + 1,
          next[j - 1] + 1,
          row[j - 1] + Number(a[i - 1] !== b[j - 1]),
        ),
      );
    row = next;
  }
  return row[b.length];
}
export function suggest(lines: string[], words: Word[], exact: Take[]) {
  const scripts = lines
    .map(tokens)
    .map((parts) => ({ parts, key: parts.join("") }));
  const candidates: Take[] = [];
  const max = Math.max(0, ...scripts.map((s) => s.parts.length)) + 1;
  const heard = words
    .map((w) => ({ ...w, key: tokens(w.text).join("") }))
    .filter((w) => w.key);
  const blocked = heard.map((w) =>
    exact.some((t) => w.start < t.end && w.end > t.start),
  );
  for (let i = 0; i < heard.length; i++) {
    let key = "";
    const hits: { score: number; take: Take; last: number }[] = [];
    for (let j = i; j < Math.min(heard.length, i + max); j++) {
      if (blocked[j] || (j > i && heard[j].start - heard[j - 1].end >= 2))
        break;
      key += heard[j].key;
      if (j === i) continue;
      scripts.forEach((s, line) => {
        if (
          s.parts.length < 3 ||
          s.key.length < 10 ||
          Math.abs(s.key.length - key.length) > s.key.length * 0.28
        )
          return;
        if (
          !key.startsWith(s.key.slice(0, 3)) ||
          !key.endsWith(s.key.slice(-3))
        )
          return;
        const score = distance(s.key, key) / s.key.length;
        if (score <= 0.28)
          hits.push({
            score,
            last: j,
            take: {
              line,
              start: heard[i].start,
              end: heard[j].end,
              text: heard
                .slice(i, j + 1)
                .map((w) => w.text)
                .join(" "),
            },
          });
      });
    }
    hits.sort((a, b) => a.score - b.score);
    const best = hits[0];
    if (
      !best ||
      hits.some(
        (h) => h.take.line !== best.take.line && h.score - best.score < 0.06,
      )
    )
      continue;
    candidates.push(best.take);
    i = best.last;
  }
  return candidates;
}
