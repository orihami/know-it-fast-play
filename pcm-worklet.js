// マイクの音を 16kHz・16bit・モノラルにして 40ms ごとに渡す(高精度の聞き取り用。サーバー経由で Azure へ)
class Pcm16 extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.out = new Int16Array(640); this.n = 0 }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // 16kHz で動いていればそのまま、ちがえば間引く(step ごとに1つ取る)
    for (; this.pos < ch.length; this.pos += this.step) {
      const v = Math.max(-1, Math.min(1, ch[Math.floor(this.pos)]));
      this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      if (this.n === this.out.length) { this.port.postMessage(this.out.buffer, [this.out.buffer]); this.out = new Int16Array(640); this.n = 0 }
    }
    this.pos -= ch.length;
    return true;
  }
}
registerProcessor('pcm16', Pcm16);
