// Fim da cadeia de áudio, na thread de áudio: compressor suave para "colar" a mistura e limitador com antecipação.
// O limitador olha 5 ms à frente e baixa o volume antes do pico chegar, então a saída nunca passa de -1 dBFS
// e nada estoura. Os compressores nativos do navegador somam ganho por conta própria; este não soma nada escondido.
const CEIL = Math.pow(10, -1 / 20);       // teto: -1 dBFS
const db = g => 20 * Math.log10(Math.max(g, 1e-9));
const lin = d => Math.pow(10, d / 20);

class Master extends AudioWorkletProcessor {
  constructor() {
    super();
    const sr = sampleRate;
    this.L = Math.max(1, Math.round(sr * .005));          // antecipação do limitador
    this.dl = [new Float32Array(this.L), new Float32Array(this.L)]; this.w = 0;
    this.q = new Float32Array(this.L + 2); this.qi = new Float64Array(this.L + 2); this.qh = 0; this.qt = 0; this.n = 0;   // mínimo deslizante
    this.gLim = 1;
    this.limAtk = 1 - Math.exp(-1 / (this.L / 4));       // chega ao alvo dentro da janela de antecipação
    this.limRel = 1 - Math.exp(-1 / (sr * .08));
    // Compressor: limiar -18 dBFS, razão 2:1, joelho de 8 dB, ataque 12 ms, soltura 160 ms, ganho de saída +4 dB
    this.thr = -18; this.ratio = 2; this.knee = 8; this.makeup = lin(4);
    this.det = 0; this.detA = 1 - Math.exp(-1 / (sr * .012)); this.detR = 1 - Math.exp(-1 / (sr * .16));
    this.gr = 0;        // redução em dB (para o medidor)
    this.t = 0;
  }
  /** Redução do compressor em dB para um nível de entrada em dB (joelho suave). */
  curve(x) {
    const { thr, ratio, knee } = this, over = x - thr;
    if (2 * over < -knee) return 0;
    if (2 * Math.abs(over) <= knee) return (1 / ratio - 1) * Math.pow(over + knee / 2, 2) / (2 * knee);
    return (1 / ratio - 1) * over;
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0], n = out[0].length;
    const iL = inp[0] || new Float32Array(n), iR = inp[1] || iL, oL = out[0], oR = out[1] || out[0];
    const L = this.L, dL = this.dl[0], dR = this.dl[1], q = this.q, qi = this.qi, cap = L + 2;   // janela: o sample que sai agora e os L que vêm atrás
    for (let i = 0; i < n; i++) {
      // 1. Compressor (detector de pico suavizado, em dB)
      let x = Math.max(Math.abs(iL[i]), Math.abs(iR[i]));
      this.det += (x - this.det) * (x > this.det ? this.detA : this.detR);
      const gc = lin(this.curve(db(this.det))) * this.makeup;
      const l = iL[i] * gc, r = iR[i] * gc;
      // 2. Limitador: ganho necessário para este sample, mínimo da janela que ainda vai sair
      const peak = Math.max(Math.abs(l), Math.abs(r)), need = peak > CEIL ? CEIL / peak : 1, idx = this.n++;
      while (this.qt !== this.qh && q[(this.qt - 1 + cap) % cap] >= need) this.qt = (this.qt - 1 + cap) % cap;
      q[this.qt] = need; qi[this.qt] = idx; this.qt = (this.qt + 1) % cap;
      while (qi[this.qh] < idx - L) this.qh = (this.qh + 1) % cap;
      const target = q[this.qh];
      this.gLim += (target - this.gLim) * (target < this.gLim ? this.limAtk : this.limRel);
      // 3. Atraso de antecipação e saída, com uma trava final que nunca deixa passar do teto
      const yl = dL[this.w] * this.gLim, yr = dR[this.w] * this.gLim;
      dL[this.w] = l; dR[this.w] = r; this.w = (this.w + 1) % L;
      oL[i] = yl > CEIL ? CEIL : yl < -CEIL ? -CEIL : yl;
      if (oR !== oL) oR[i] = yr > CEIL ? CEIL : yr < -CEIL ? -CEIL : yr;
      this.gr = db(gc / this.makeup) + db(this.gLim);
    }
    if ((this.t += n) >= sampleRate / 10) { this.t = 0; this.port.postMessage(this.gr); }   // redução de ganho, 10 vezes por segundo
    return true;
  }
}
registerProcessor('master', Master);
