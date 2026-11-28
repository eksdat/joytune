// Seis cordas dedilhadas na thread de áudio (Karplus-Strong estendido).
// Cada corda é uma linha de atraso com o comprimento de um período: o ruído da palhetada circula por ela
// e um filtro no laço tira os agudos a cada volta, como a corda real perde energia. Corda nova na mesma
// corda corta a anterior, como no instrumento. Recebe mensagens da thread principal; não conhece controle nem tela.
const SIZE = 8192;            // amostras por corda: cobre Mi grave dois tons abaixo a 192 kHz
const MASK = SIZE - 1;

class GString {
  constructor(i) {
    this.d = new Float32Array(SIZE); this.w = 0; this.i = i;
    this.f = 0; this.N = 100; this.C = 0; this.apIn = 0; this.apOut = 0; this.prev = 0;
    this.g = 0; this.S = .5; this.damp = 0; this.level = 0;   // damp: tempo de queda forçado (mão abafando), 0 = solta
    const p = (i - 2.5) / 2.5 * .35;   // graves um pouco à esquerda, agudas à direita, como um microfone em frente ao violão
    this.l = Math.cos((p + 1) * Math.PI / 4); this.r = Math.sin((p + 1) * Math.PI / 4);
  }
  tune(f, bendRatio) {
    // Atraso total do laço = N inteiro + passa-tudo fracionário + S (atraso do filtro do laço)
    const D = sampleRate / (f * bendRatio) - this.S;
    let N = Math.floor(D), frac = D - N; if (frac < .1) { N -= 1; frac += 1; }
    this.N = Math.max(2, Math.min(SIZE - 2, N)); this.C = (1 - frac) / (1 + frac);
  }
}

class Strings extends AudioWorkletProcessor {
  constructor() {
    super();
    this.s = Array.from({ length: 6 }, (_, i) => new GString(i));
    this.q = [];                                   // palhetadas agendadas, em ordem de tempo
    this.p = { t60: 3, bright: .5, pick: .13, gain: .22 };
    this.mute = 0; this.bend = 0; this.bendNow = 0; this.vib = 0; this.ph = 0;
    this.port.onmessage = e => this.onMsg(e.data);
  }
  onMsg(m) {
    if (m.type === 'pluck') {
      const at = Math.round(m.when * sampleRate), q = this.q; let k = q.length;
      while (k > 0 && q[k - 1].at > at) k--;
      q.splice(k, 0, { at, s: m.s, midi: m.midi, vel: m.vel });
    } else if (m.type === 'damp') { for (const i of m.s) { this.s[i].damp = .08; this.retune(this.s[i]); } }
    else if (m.type === 'choke') { this.q.length = 0; for (const st of this.s) { st.damp = .05; this.retune(st); } }
    else if (m.type === 'params') { Object.assign(this.p, m.p); for (const st of this.s) this.retune(st); }
    else if (m.type === 'mute') { this.mute = m.v; for (const st of this.s) this.retune(st); }
    else if (m.type === 'bend') this.bend = m.cents;
    else if (m.type === 'vib') this.vib = m.cents;
    else if (m.type === 'ping') this.port.postMessage('pong');
  }
  /** Perda por volta: tempo de queda (T60) maior nas graves; abafar com a mão encurta e escurece. */
  loss(st) {
    const t60 = st.damp || Math.max(.12, this.p.t60 * Math.pow(196 / st.f, .35) * (1 - .93 * this.mute));
    st.g = Math.pow(10, -3 / (t60 * st.f));
    st.S = .5 - .38 * this.p.bright * (1 - this.mute);
  }
  retune(st) { if (!st.f) return; this.loss(st); st.tune(st.f, Math.pow(2, this.bendNow / 1200)); }
  pluck(ev) {
    const st = this.s[ev.s], f = 440 * Math.pow(2, (ev.midi - 69) / 12);
    st.f = f; st.damp = 0; this.retune(st);
    // Excitação: ruído filtrado (palhetada forte = mais agudos) com o pente da posição da palheta
    const N = st.N, amp = ev.vel, a = .25 + .7 * ev.vel * (.4 + .6 * this.p.bright) * (1 - .6 * this.mute);
    const ex = new Float32Array(N); let y = 0, sum = 0;
    for (let n = 0; n < N; n++) { y += a * ((Math.random() * 2 - 1) - y); ex[n] = y; }
    const P = Math.max(1, Math.round(this.p.pick * N));
    for (let n = N - 1; n >= P; n--) ex[n] -= ex[n - P];
    for (let n = 0; n < N; n++) sum += ex[n] * ex[n];
    const k = amp / Math.sqrt(sum / N + 1e-9) * .5;
    for (let n = 0; n < N; n++) { const j = (st.w - N + n + SIZE) & MASK; st.d[j] = st.d[j] * .15 + ex[n] * k; }
    st.apIn = 0; st.apOut = 0; st.prev = 0; st.level = 1;
  }
  process(_, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || out[0], n = L.length, start = currentFrame;
    // Curva e vibrato: muda a afinação das cordas soando uma vez por bloco (suave o bastante, sem cliques)
    this.ph += 2 * Math.PI * 5.4 * n / sampleRate; if (this.ph > 6.283) this.ph -= 6.283;
    const target = this.bend + this.vib * Math.sin(this.ph);
    if (Math.abs(target - this.bendNow) > .2) {
      this.bendNow += (target - this.bendNow) * .35;
      const ratio = Math.pow(2, this.bendNow / 1200);
      for (const st of this.s) if (st.f && st.level > 1e-5) st.tune(st.f, ratio);
    }
    const q = this.q;
    for (let i = 0; i < n; i++) {
      while (q.length && q[0].at <= start + i) this.pluck(q.shift());
      let l = 0, r = 0;
      for (let k = 0; k < 6; k++) {
        const st = this.s[k]; if (st.level < 1e-5) continue;
        const x = st.d[(st.w - st.N) & MASK];
        const y = st.C * x + st.apIn - st.C * st.apOut; st.apIn = x; st.apOut = y;
        const v = ((1 - st.S) * y + st.S * st.prev) * st.g;
        st.prev = y; st.d[st.w] = v; st.w = (st.w + 1) & MASK;
        const o = v * this.p.gain; l += o * st.l; r += o * st.r;
        st.level = st.level * .9995 + Math.abs(v) * .0005;   // envelope: corda parada sai do cálculo
      }
      L[i] = l; if (R !== L) R[i] = r;
    }
    return true;
  }
}
registerProcessor('strings', Strings);
