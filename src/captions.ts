export type Cue = {
  index: number;
  start: number;
  end: number;
  text: string;
};

export function formatTimestamp(seconds: number, msSeparator: "," | ".") {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const s = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const m = totalMinutes % 60;
  const h = Math.floor(totalMinutes / 60);
  return (
    [h, m, s].map((n) => String(n).padStart(2, "0")).join(":") +
    msSeparator +
    String(ms).padStart(3, "0")
  );
}

export function buildCues(
  lines: string[],
  timeline: { start: number; length: number }[],
): Cue[] {
  const cues: Cue[] = [];
  for (let i = 0; i < Math.min(lines.length, timeline.length); i++) {
    const text = lines[i].trim();
    if (!text) continue;
    const start = Math.max(0, timeline[i].start);
    const end = Math.max(start, start + timeline[i].length);
    cues.push({ index: cues.length + 1, start, end, text });
  }
  return cues;
}

export function formatSrt(cues: Cue[]) {
  if (!cues.length) return "";
  return (
    cues
      .map(
        (cue) =>
          `${cue.index}\n${formatTimestamp(cue.start, ",")} --> ${formatTimestamp(cue.end, ",")}\n${cue.text}`,
      )
      .join("\n\n") + "\n"
  );
}

export function formatVtt(cues: Cue[]) {
  if (!cues.length) return "WEBVTT\n";
  return (
    "WEBVTT\n\n" +
    cues
      .map(
        (cue) =>
          `${cue.index}\n${formatTimestamp(cue.start, ".")} --> ${formatTimestamp(cue.end, ".")}\n${cue.text}`,
      )
      .join("\n\n") +
    "\n"
  );
}
