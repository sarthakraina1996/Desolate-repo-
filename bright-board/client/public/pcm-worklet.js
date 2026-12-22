// Hands raw microphone samples to the page, which cuts them at pauses. Nothing is kept here.
class Pcm extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch) for (const x of ch) { this.buf[this.n++] = x; if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; } }
    return true;
  }
}
registerProcessor('pcm', Pcm);
