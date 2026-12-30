class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const x = inputs[0]?.[0];
    if (x) this.port.postMessage(x);
    return true;
  }
}
registerProcessor("capture", Capture);
