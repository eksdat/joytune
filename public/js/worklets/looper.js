// Looper na thread de áudio: grava o que você toca (o canal do solo) em ciclos do tamanho de N compassos,
// sobrepõe camadas e toca tudo junto, no tempo do ritmo. A thread principal só diz quando começar (em frames
// do relógio do áudio) e quantos frames tem o ciclo; o resto acontece aqui, sample a sample, sem atraso.
const MAX_LAYERS = 8;

class Looper extends AudioWorkletProcessor {
  constructor() {
    super();
    this.layers = [];          // cada camada: [Float32Array esquerda, Float32Array direita]
    this.len = 0; this.origin = 0;   // tamanho do ciclo e frame em que o ciclo começou
    this.rec = null;           // gravação em andamento: { at, buf, n }
    this.paused = false;       // ritmo parado: o loop fica em silêncio até o ritmo voltar
    this.port.onmessage = e => this.msg(e.data);
  }
  msg(m) {
    if (m.cmd === 'rec') {
      if (this.rec || this.layers.length >= MAX_LAYERS) return;
      if (!this.layers.length) { this.len = m.len; this.origin = m.at; }
      this.rec = { at: m.at, buf: [new Float32Array(this.len), new Float32Array(this.len)], n: 0 };
      this.post();
    } else if (m.cmd === 'cancel') { this.rec = null; if (!this.layers.length) this.len = 0; this.post(); }
    else if (m.cmd === 'undo') { if (this.rec) this.rec = null; else this.layers.pop(); if (!this.layers.length) this.len = 0; this.post(); }
    else if (m.cmd === 'clear') { this.layers = []; this.rec = null; this.len = 0; this.post(); }
    else if (m.cmd === 'pause') { this.paused = true; this.rec = null; if (!this.layers.length) this.len = 0; this.post(); }
    else if (m.cmd === 'realign') { this.paused = false; this.origin = m.at; this.post(); }   // o ritmo recomeçou: o ciclo volta a partir do primeiro tempo
  }
  post() { this.port.postMessage({ layers: this.layers.length, recording: !!this.rec, armed: !!this.rec && this.rec.n === 0, len: this.len, origin: this.origin, paused: this.paused }); }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0], n = out[0].length, oL = out[0], oR = out[1] || out[0];
    const iL = inp && inp[0], iR = inp && (inp[1] || inp[0]);
    const L = this.len, layers = this.layers;
    for (let i = 0; i < n; i++) {
      const f = currentFrame + i;
      let l = 0, r = 0;
      if (L && !this.paused && f >= this.origin) {
        const k = (f - this.origin) % L;
        for (let j = 0; j < layers.length; j++) { l += layers[j][0][k]; r += layers[j][1][k]; }
        const rc = this.rec;
        if (rc && f >= rc.at && iL) {   // grava um ciclo inteiro a partir do frame marcado, na posição certa do ciclo
          rc.buf[0][k] = iL[i]; rc.buf[1][k] = iR[i];
          if (++rc.n >= L) { layers.push(rc.buf); this.rec = null; this.post(); }
        }
      }
      oL[i] = l; if (oR !== oL) oR[i] = r;
    }
    if (this.rec && this.rec.n > 0 && this.rec.n < n + 1) this.post();   // avisa quando a gravação de fato começou
    return true;
  }
}
registerProcessor('looper', Looper);
