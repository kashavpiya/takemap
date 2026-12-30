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
