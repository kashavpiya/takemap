import type { Take, Word } from "./match";

export function rank(
  takes: Take[],
  exact: Take[],
  words: Word[],
  audio: Float32Array,
  rate: number,
  baselineEnd = Infinity,
) {
  const metrics = takes.map((t) => {
    const samples = audio.subarray(
      Math.round(t.start * rate),
      Math.round(t.end * rate),
    );
    let energy = 0,
      peaks = 0;
    for (const x of samples) {
      energy += x * x;
      if (Math.abs(x) >= 0.995) peaks++;
    }
    const spoken = words.filter(
      (w) => w.start >= t.start && w.end <= t.end && w.text.trim(),
    );
    let gap = 0;
    for (let i = 1; i < spoken.length; i++)
      gap = Math.max(gap, spoken[i].start - spoken[i - 1].end);
    const speed = spoken.length / Math.max(0.1, t.end - t.start);
    return {
      speed,
      gap,
      level: Math.sqrt(energy / Math.max(1, samples.length)),
      peaks: peaks / Math.max(1, samples.length),
    };
  });
  const speeds = metrics
    .filter((_, i) => takes[i].start < baselineEnd)
    .map((m) => m.speed)
    .filter(Boolean)
    .sort((a, b) => a - b);
  const mid = Math.floor(speeds.length / 2);
  const typical = speeds.length
    ? (speeds[mid] + speeds[Math.floor((speeds.length - 1) / 2)]) / 2
    : 0;
  return metrics.map(({ speed, gap, level, peaks }, i) => {
    const penalties = {
      "wording differs": exact.includes(takes[i]) ? 0 : 22,
      "near clipping": Math.min(35, Math.round(peaks * 8000)),
      "low volume": Math.round(30 * Math.max(0, 1 - level / 0.025)),
      "long pause": Math.min(30, Math.round(Math.max(0, gap - 0.45) * 40)),
      "pace differs":
        speeds.length >= 3 && typical
          ? Math.min(
              15,
              Math.round(Math.max(0, Math.abs(speed / typical - 1) - 0.2) * 30),
            )
          : 0,
    };
    const score = Math.max(
      0,
      100 - Object.values(penalties).reduce((a, b) => a + b, 0),
    );
    return {
      score,
      flags: Object.entries(penalties)
        .filter(([, v]) => v > 0)
        .map(([label]) => label),
    };
  });
}
export function recommend(
  takes: Take[],
  ratings: { score: number }[],
  line: number,
) {
  return takes.reduce(
    (best, t, i) =>
      t.line === line && (best < 0 || ratings[i].score > ratings[best].score)
        ? i
        : best,
    -1,
  );
}
