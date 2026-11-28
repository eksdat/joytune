// Guitarra e violão: seis cordas físicas (AudioWorklet) com caixa ou amplificador, palhetada e dedilhado.
// Recebe formas de acorde prontas (notas por corda) e pedidos de batida; não conhece controle nem tela.
import { clamp, lerp, mtof, driveCurve } from './util.js';
import { STRINGS } from './sounds.js';

export class Guitar {
  constructor(E, out) {
    const c = this.c = E.ctx; this.E = E; this.out = out;
    this.bus = c.createGain();                       // entrada do timbre (cordas)
    this.post = c.createGain(); this.post.gain.value = 1.8; this.post.connect(out);   // no mesmo nível do sax no mixer
    this.chain = [];
    // Equalizador do amplificador (graves, médios, agudos), depois os pedais: chorus e trêmolo
    const shelf = (type, f) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.gain.value = 0; return x; };
    this.eqLo = shelf('lowshelf', 120); this.eqMid = shelf('peaking', 750); this.eqMid.Q.value = .8; this.eqHi = shelf('highshelf', 3200);
    this.eqLo.connect(this.eqMid); this.eqMid.connect(this.eqHi);
    this.chDry = c.createGain(); this.chWet = c.createGain(); this.chWet.gain.value = 0;
    this.chDelay = c.createDelay(.05); this.chDelay.delayTime.value = .014;
    this.chLfo = c.createOscillator(); this.chLfo.frequency.value = .9; this.chDepth = c.createGain(); this.chDepth.gain.value = .0035;
    this.chLfo.connect(this.chDepth); this.chDepth.connect(this.chDelay.delayTime); this.chLfo.start();
    this.trem = c.createGain(); this.tremLfo = c.createOscillator(); this.tremDepth = c.createGain(); this.tremDepth.gain.value = 0;
    this.tremLfo.connect(this.tremDepth); this.tremDepth.connect(this.trem.gain); this.tremLfo.start();
    this.eqHi.connect(this.chDry); this.eqHi.connect(this.chDelay); this.chDelay.connect(this.chWet);
    this.chDry.connect(this.trem); this.chWet.connect(this.trem); this.trem.connect(this.post);
    this.amp = { gain: 50, bass: 0, mid: 0, treble: 0, chorus: 0, trem: 0, strum: 50 }; this.bpm = 100;
    this.node = null; this.ready = false; this.fallback = [];   // reserva sem AudioWorklet: um oscilador por corda
    this.timbre = null;
  }
  /** Carrega o processador das cordas. Sem AudioWorklet, segue com um som mais simples. */
  async load() {
    try {
      await this.c.audioWorklet.addModule(new URL('./worklets/strings.js', import.meta.url));
      this.node = new AudioWorkletNode(this.c, 'strings', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      this.node.connect(this.bus); this.ready = true;
      if (this.timbre) this.setTimbre(this.timbre.id);
    } catch (e) { this.node = null; }
  }
  send(m) { if (this.node) this.node.port.postMessage(m); }
  /** Troca o timbre: parâmetros das cordas e a cadeia de caixa (violão) ou amplificador (guitarra). */
  setTimbre(id) {
    const T = STRINGS[id]; if (!T) return; const c = this.c;
    this.timbre = { id, ...T };
    this.send({ type: 'params', p: { t60: T.t60, bright: T.bright, pick: T.pick, gain: T.gain } });
    try { this.bus.disconnect(); } catch (e) { /* nada ligado */ }
    for (const n of this.chain) { try { n.disconnect(); } catch (e) { /* já solto */ } }
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = T.hp; hp.Q.value = .6;
    const nodes = [hp];
    if (T.drive) {
      // Ganho do amplificador: 50 = o timbre como foi pensado; menos limpa, mais distorce (o volume percebido fica parecido)
      const k = T.drive * Math.pow(2, (this.amp.gain - 50) / 25), hot = k > 2;
      const pre = c.createGain(); pre.gain.value = hot ? 3.2 : 1.4;
      const sh = c.createWaveShaper(); sh.curve = driveCurve(Math.max(.5, k)); sh.oversample = '4x';
      const level = c.createGain(); level.gain.value = hot ? .14 * Math.pow(T.drive / k, .35) : .8;
      nodes.push(pre, sh, level);
    }
    for (const [f, q, g] of T.peaks) { const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = f; pk.Q.value = q; pk.gain.value = g; nodes.push(pk); }
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = T.lp; lp.Q.value = .5; nodes.push(lp);
    this.bus.connect(nodes[0]); for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]); nodes[nodes.length - 1].connect(this.eqLo);
    this.chain = nodes;
  }
  /** Amplificador, pedais e mão: { gain, bass, mid, treble (dB), chorus, trem (0–100), strum (velocidade 0–100) }. */
  setAmp(a) {
    const prevGain = this.amp.gain; this.amp = { ...this.amp, ...a }; const t = this.c.currentTime, A = this.amp;
    this.eqLo.gain.setTargetAtTime(A.bass, t, .03); this.eqMid.gain.setTargetAtTime(A.mid, t, .03); this.eqHi.gain.setTargetAtTime(A.treble, t, .03);
    this.chWet.gain.setTargetAtTime(A.chorus / 100 * .8, t, .03); this.chDry.gain.setTargetAtTime(1 - A.chorus / 100 * .25, t, .03);
    const d = A.trem / 100 * .45; this.tremDepth.gain.setTargetAtTime(d, t, .03); this.trem.gain.setTargetAtTime(1 - d, t, .03);
    this.setTempo(this.bpm);
    if (A.gain !== prevGain && this.timbre) this.setTimbre(this.timbre.id);
  }
  /** Trêmolo no tempo do ritmo: duas pulsadas por batida (colcheias). */
  setTempo(bpm) { this.bpm = bpm; this.tremLfo.frequency.setTargetAtTime(bpm / 60 * 2, this.c.currentTime, .05); }
  /**
    Batida: notes = nota MIDI por corda (6ª a 1ª; null = corda abafada). dir 'down' vai do grave ao agudo pegando todas;
    'up' volta do agudo e pega só as quatro mais agudas, como na mão. vel 0–1: mais forte = mais rápida e mais brilhante.
    Devolve as cordas tocadas, em ordem.
  */
  strum(notes, dir, vel, when = 0) {
    const on = [0, 1, 2, 3, 4, 5].filter(s => notes[s] != null);
    const order = dir === 'up' ? on.slice(-4).reverse() : on;
    const speed = Math.pow(2, (50 - this.amp.strum) / 50);   // velocidade da batida: 0 = o dobro do tempo entre cordas, 100 = metade
    const gap = (dir === 'up' ? lerp(.013, .006, vel) : lerp(.018, .008, vel)) * speed;
    const t0 = Math.max(when, this.c.currentTime);
    const off = [0, 1, 2, 3, 4, 5].filter(s => notes[s] == null);
    if (off.length) this.send({ type: 'damp', s: off });
    order.forEach((s, k) => {
      // primeira corda da batida um pouco mais forte; pequena variação, como mão humana
      const v = clamp(vel * (k === 0 ? 1 : .9) * (.94 + Math.random() * .12), .05, 1);
      this.pluck(s, notes[s], v, t0 + k * gap * (.85 + Math.random() * .3));
    });
    return order;
  }
  /** Uma corda só (dedilhado). */
  pluck(s, midi, vel, when = 0) {
    if (this.node) { this.send({ type: 'pluck', s, midi, vel, when }); return; }
    this.fallbackPluck(s, midi, vel, Math.max(when, this.c.currentTime));
  }
  setMute(v) { this.mute = v; this.send({ type: 'mute', v: clamp(v, 0, 1) }); }
  setBend(cents) { this.send({ type: 'bend', cents }); }
  setVibrato(cents) { this.send({ type: 'vib', cents }); }
  choke() { this.send({ type: 'choke' }); for (const f of this.fallback) if (f) f.g.gain.setTargetAtTime(0, this.c.currentTime, .02); }

  /** Reserva para navegador sem AudioWorklet: dente de serra com filtro que fecha rápido, uma voz por corda. */
  fallbackPluck(s, midi, vel, t) {
    const c = this.c, prev = this.fallback[s];
    if (prev) { prev.g.gain.cancelScheduledValues(t); prev.g.gain.setTargetAtTime(0, t, .01); prev.o.stop(t + .1); }
    const T = this.timbre || STRINGS.nylon, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = mtof(midi); lp.type = 'lowpass'; lp.Q.value = .8;
    const dec = T.t60 / 6 * (1 - .8 * (this.mute || 0));
    lp.frequency.setValueAtTime(800 + 5000 * vel * T.bright, t); lp.frequency.setTargetAtTime(300, t, dec / 2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25 * vel, t + .003); g.gain.setTargetAtTime(0, t + .004, dec);
    o.connect(lp); lp.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dec * 7);
    this.fallback[s] = { o, g };
  }
}
