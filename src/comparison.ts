import { diffArrays } from "diff";
export function compare(script: string, heard: string) {
  const split = (text: string) => text.trim().split(/\s+/);
  const clean = (s: string) =>
    s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
  const a = split(script),
    b = split(heard);
  const left = new Set<number>(),
    right = new Set<number>();
  let i = 0,
    j = 0;
  for (const part of diffArrays(a.map(clean), b.map(clean))) {
    for (const _ of part.value) {
      if (part.removed) left.add(i++);
      else if (part.added) right.add(j++);
      else {
        i++;
        j++;
      }
    }
  }
  return [
    a.map((word, k) => ({ word, changed: left.has(k) })),
    b.map((word, k) => ({ word, changed: right.has(k) })),
  ];
}
