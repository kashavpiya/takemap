import { match, suggest, type Word, type Take } from "./match.ts";
export type Retake = {
  firstWord: number;
  start: number;
  exact: Take[];
  possible: Take[];
};
export function appendRead(
  original: Float32Array,
  previous: Word[],
  samples: Float32Array,
  heard: Word[],
  line: number,
  script: string,
  rate: number,
) {
  const offset = original.length + Math.round(rate * 0.3);
  const start = offset / rate;
  const shifted = heard.map((w) => ({
    ...w,
    start: start + w.start,
    end: start + w.end,
  }));
  const direct = match([script], shifted);
  const uncertain = suggest([script], shifted, direct);
  if (!direct.length && !uncertain.length) return null;
  const audio = new Float32Array(offset + samples.length);
  audio.set(original);
  audio.set(samples, offset);
  const target = (t: Take) => ({ ...t, line });
  return {
    audio,
    words: [...previous, ...shifted],
    segment: {
      start,
      firstWord: previous.length,
      exact: direct.map(target),
      possible: uncertain.map(target),
    },
  };
}
