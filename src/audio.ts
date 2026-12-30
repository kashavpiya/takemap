export const rate = 16000;
export function wav(samples: Float32Array) {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  function label(offset: number, s: string) {
    [...s].forEach((c, i) => data.setUint8(offset + i, c.charCodeAt(0)));
  }
  label(0, "RIFF");
  label(8, "WAVEfmt ");
  label(36, "data");
  for (const [k, v] of [
    [4, data.byteLength - 8],
    [16, 16],
    [24, rate],
    [28, rate * 2],
    [40, samples.length * 2],
  ])
    data.setUint32(k, v, true);
  for (const [k, v] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    data.setUint16(k, v, true);
  samples.forEach((x, i) =>
    data.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x)) * 32767, true),
  );
  return new Blob([data], { type: "audio/wav" });
}
export async function capture(
  push: (x: Float32Array) => void,
  ended: () => void,
) {
  const ctx = new AudioContext({ sampleRate: rate });
  let stream: MediaStream | undefined;
  function close() {
    stream?.getTracks().forEach((t) => t.stop());
    void ctx.close();
  }
  try {
    await ctx.resume();
    await ctx.audioWorklet.addModule("/capture.js");
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks()[0].onended = ended;
    const node = new AudioWorkletNode(ctx, "capture");
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    node.port.onmessage = (e) => push(e.data);
    return () => {
      node.port.close();
      close();
    };
  } catch (e) {
    close();
    throw e;
  }
}

type Span = { start: number; end: number };
// Only cut the quiet center of a timestamp gap, leaving 160 ms beside each word.
export function pauseCuts(source: Float32Array, take: Span, words: Span[]) {
  const cuts: { from: number; to: number }[] = [];
  const inside = words.filter(
    (w) => w.start >= take.start && w.end <= take.end,
  );
  for (let i = 1; i < inside.length; i++) {
    const left = inside[i - 1].end,
      right = inside[i].start;
    if (right - left < 0.7) continue;
    const from = Math.round((left + 0.16) * rate),
      to = Math.round((right - 0.16) * rate);
    if (to > source.length || from < 0) continue;
    // Reject the whole cut if any 10 ms frame rises above -46 dBFS.
    let quiet = true;
    for (let k = from; k < to; k += 160) {
      let energy = 0;
      const end = Math.min(k + 160, to);
      for (let j = k; j < end; j++) energy += source[j] ** 2;
      if (energy / (end - k) > 0.005 ** 2) {
        quiet = false;
        break;
      }
    }
    if (quiet) cuts.push({ from, to });
  }
  return cuts;
}
function shorten(
  source: Float32Array,
  start: number,
  end: number,
  cuts: ReturnType<typeof pauseCuts>,
) {
  if (!cuts.length) return source.subarray(start, end);
  const clip = new Float32Array(
    end - start - cuts.reduce((n, c) => n + c.to - c.from, 0),
  );
  const initial = start;
  let pos = 0;
  for (const { from, to } of cuts) {
    clip.set(source.subarray(start, from), pos);
    pos += from - start;
    start = to;
  }
  clip.set(source.subarray(start, end), pos);
  let removed = 0;
  for (const { from, to } of cuts) {
    const join = from - initial - removed;
    for (let i = 0; i < 80; i++) {
      clip[join - 1 - i] *= i / 80;
      clip[join + i] *= i / 80;
    }
    removed += to - from;
  }
  return clip;
}
function clipBounds(source: Float32Array, take: Span, words: Span[]) {
  let from = Math.max(0, take.start - 0.08),
    to = take.end + 0.1;
  for (const w of words) {
    if (w.end <= take.start) from = Math.max(from, w.end);
    if (w.start >= take.end) to = Math.min(to, w.start);
  }
  return {
    start: Math.round(from * rate),
    end: Math.min(source.length, Math.round(to * rate)),
  };
}
// Compute assembled clip sample count without copying or fading audio buffers.
export function clipLength(
  source: Float32Array,
  take: Span | undefined,
  words: Span[],
  trim = false,
) {
  if (!take) throw Error("Missing take");
  const { start, end } = clipBounds(source, take, words);
  const removed = trim
    ? pauseCuts(source, take, words).reduce((n, c) => n + c.to - c.from, 0)
    : 0;
  return Math.max(0, end - start - removed);
}
// Keep padding within the neighboring word boundaries, even when reordering clips.
export function assemble(
  source: Float32Array,
  selected: (Span | undefined)[],
  words: Span[],
  trim = false,
  gapMs = 250,
) {
  const gap = Math.round((rate * gapMs) / 1000),
    fade = Math.round(rate * 0.005);
  const clips = selected.map((t) => {
    if (!t) throw Error("Missing take");
    const { start, end } = clipBounds(source, t, words);
    return shorten(source, start, end, trim ? pauseCuts(source, t, words) : []);
  });
  const result = new Float32Array(
    clips.reduce((n, c) => n + c.length, 0) +
      Math.max(0, clips.length - 1) * gap,
  );
  let offset = 0;
  for (const clip of clips) {
    result.set(clip, offset);
    for (let i = 0; i < Math.min(fade, Math.floor(clip.length / 2)); i++) {
      result[offset + i] *= i / fade;
      result[offset + clip.length - 1 - i] *= i / fade;
    }
    offset += clip.length + gap;
  }
  return result;
}

// Decode and resample locally. Average channels instead of dropping one side.
export async function decode(file: File) {
  const ctx = new OfflineAudioContext(1, 1, rate);
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const samples = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < samples.length; i++)
      samples[i] += channel[i] / buffer.numberOfChannels;
  }
  if (!samples.length) throw Error("Empty file");
  return samples;
}
