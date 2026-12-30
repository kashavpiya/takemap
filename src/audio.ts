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
// Keep padding within the neighboring word boundaries, even when reordering clips.
export function assemble(
  source: Float32Array,
  selected: (Span | undefined)[],
  words: Span[],
) {
  const gap = Math.round(rate * 0.25),
    fade = Math.round(rate * 0.005);
  const clips = selected.map((t) => {
    if (!t) throw Error("Missing take");
    let from = Math.max(0, t.start - 0.08),
      to = t.end + 0.1;
    for (const w of words) {
      if (w.end <= t.start) from = Math.max(from, w.end);
      if (w.start >= t.end) to = Math.min(to, w.start);
    }
    return source.subarray(Math.round(from * rate), Math.round(to * rate));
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
