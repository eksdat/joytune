// Motor de áudio (Web Audio): instrumentos, canais, efeitos e master. Não conhece controle nem interface.
import { clamp, mtof, driveCurve } from './util.js';
import { LEAD, HARM, KITS } from './sounds.js';
import { Guitar } from './guitar.js';
import { cfg } from './config.js';

export const faderGain = v => Math.pow(v / 100, 2) * 1.6;
export const toDb = g => g <= 0.0001 ? '−∞' : (20 * Math.log10(g)).toFixed(1);
export { driveCurve };

/*
  Equilíbrio de fábrica entre os canais, antes dos faders (medido em RMS no ritmo padrão): bateria e baixo no
  mesmo nível, harmonia logo abaixo e o solo por cima, sem engolir a banda. Os faders do mixer partem daqui.
*/
const TRIM = { lead: .6, harm: 2.8, bass: .42, drums: 1 };

export class Channel {
  constructor(E, id, pan = 0) {
    const c = E.ctx; this.E = E; this.id = id;
    this.input = c.createGain(); this.input.gain.value = TRIM[id] ?? 1; this.pan = c.createStereoPanner(); this.pan.pan.value = pan;
    this.fader = c.createGain(); this.mute = c.createGain(); this.an = c.createAnalyser(); this.an.fftSize = 512;
    this.input.connect(this.pan); this.pan.connect(this.fader); this.fader.connect(this.mute); this.mute.connect(E.masterIn); this.mute.connect(this.an);
    this.rev = c.createGain(); this.dly = c.createGain();
    this.mute.connect(this.rev); this.rev.connect(E.revIn); this.mute.connect(this.dly); this.dly.connect(E.dlyIn);
    this.buf = new Float32Array(512); this.apply();
  }
  apply() {
    const m = cfg.mix[this.id], t = this.E.ctx.currentTime;
    this.fader.gain.setTargetAtTime(faderGain(m.v), t, .02);
    this.mute.gain.setTargetAtTime(m.m ? 0 : 1, t, .01);
    this.rev.gain.setTargetAtTime(m.rev / 100, t, .02);
    this.dly.gain.setTargetAtTime(m.dly / 100 * .8, t, .02);
  }
  level() { this.an.getFloatTimeDomainData(this.buf); let p = 0; for (const x of this.buf) { const a = Math.abs(x); if (a > p) p = a; } return p; }
}

export class Lead {
  constructor(E, out, scale = 1) {
    const c = this.c = E.ctx; this.E = E;
    this.oscA = c.createOscillator(); this.oscB = c.createOscillator(); this.gA = c.createGain(); this.gB = c.createGain();
    this.bend = c.createConstantSource(); this.bend.offset.value = 0;
    this.lfo = c.createOscillator(); this.autoVib = c.createGain(); this.autoVib.gain.value = 0; this.stickVib = c.createGain(); this.stickVib.gain.value = 0;
    this.lfo.connect(this.autoVib); this.lfo.connect(this.stickVib);
    for (const o of [this.oscA, this.oscB]) { this.bend.connect(o.detune); this.autoVib.connect(o.detune); this.stickVib.connect(o.detune); }
    this.pre = c.createGain(); this.oscA.connect(this.gA); this.oscB.connect(this.gB); this.gA.connect(this.pre); this.gB.connect(this.pre);
    this.f1 = c.createBiquadFilter(); this.f1.type = 'peaking'; this.f2 = c.createBiquadFilter(); this.f2.type = 'peaking';
    this.pre.connect(this.f1); this.f1.connect(this.f2);
    this.clean = c.createGain(); this.shaper = c.createWaveShaper(); this.shaper.curve = driveCurve(3.5); this.shaper.oversample = '2x';
    this.growl = c.createGain(); this.growl.gain.value = 0;
    this.f2.connect(this.clean); this.f2.connect(this.shaper); this.shaper.connect(this.growl);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.clean.connect(this.lp); this.growl.connect(this.lp);
    this.amp = c.createGain(); this.amp.gain.value = 0; this.lp.connect(this.amp);
    this.nsrc = c.createBufferSource(); this.nsrc.buffer = E.noise; this.nsrc.loop = true;
    this.nbp = c.createBiquadFilter(); this.nbp.type = 'bandpass'; this.nbp.frequency.value = 2400; this.nbp.Q.value = .8;
    this.ng = c.createGain(); this.nsrc.connect(this.nbp); this.nbp.connect(this.ng); this.ng.connect(this.amp);
    this.out = c.createGain(); this.scale = scale; this.amp.connect(this.out); this.out.connect(out);
    [this.oscA, this.oscB, this.bend, this.lfo, this.nsrc].forEach(n => n.start());
    this.air = 0; this.mute = 0; this.lockUntil = 0; this.setInstrument(cfg.inst);
  }
  get now() { return this.c.currentTime; }
  get locked() { return performance.now() < this.lockUntil; }
  setInstrument(id) {
    const I = this.I = LEAD[id];
    if (I.h) { const w = this.E.wave(I.h); this.oscA.setPeriodicWave(w); this.oscB.setPeriodicWave(w); }
    else { this.oscA.type = I.type; this.oscB.type = I.type; }
    this.oscB.detune.value = I.uni; this.gA.gain.value = 1 - I.uniMix * .5; this.gB.gain.value = I.uniMix;
    this.f1.frequency.value = I.f1[0]; this.f1.Q.value = I.f1[1]; this.f1.gain.value = I.f1[2];
    this.f2.frequency.value = I.f2[0]; this.f2.Q.value = I.f2[1]; this.f2.gain.value = I.f2[2];
    this.lp.Q.value = I.q; this.ng.gain.value = I.noise; this.lfo.frequency.value = I.avr; this.out.gain.value = I.gain * this.scale;
    this.lp.frequency.setValueAtTime(this.cutoff(this.air), this.now);
  }
  cutoff(a) { const [lo, hi] = this.I.cut; return lo * Math.pow(hi / lo, Math.pow(clamp(a, 0, 1), this.I.cc)) * (1 - .78 * this.mute); }
  setNote(m, legato) {
    const t = this.now, f = mtof(m);
    for (const o of [this.oscA, this.oscB]) { o.frequency.cancelScheduledValues(t); if (legato) o.frequency.setTargetAtTime(f, t, this.I.porta); else o.frequency.setValueAtTime(f, t); }
    this.nbp.frequency.setTargetAtTime(clamp(f * 3, 1200, 6000), t, .02);
    if (!legato) { const g = this.autoVib.gain; g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setTargetAtTime(this.I.av, t + (this.I.avDelay || .3), .25); }
  }
  setAir(a) {
    const prev = this.air; this.air = a; if (this.locked) return;
    const t = this.now, tau = a === 0 ? .035 : a < prev ? .015 : .008;
    this.amp.gain.cancelScheduledValues(t); this.amp.gain.setTargetAtTime(a, t, tau);
    this.lp.frequency.cancelScheduledValues(t); this.lp.frequency.setTargetAtTime(this.cutoff(a), t, tau + .004);
    const gr = clamp((a - .9) / .1, 0, 1); this.growl.gain.setTargetAtTime(gr * .8, t, .02); this.clean.gain.setTargetAtTime(1 - gr * .35, t, .02);
    if (a === 0) { this.autoVib.gain.cancelScheduledValues(t); this.autoVib.gain.setTargetAtTime(0, t, .05); }
  }
  articulate() { const t = this.now, a = this.air, g = this.amp.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(a * .2, t + .018); g.linearRampToValueAtTime(a, t + .042); this.lockUntil = performance.now() + 45; }
  fall(from) {
    const t = this.now, p = this.bend.offset, g = this.amp.gain;
    p.cancelScheduledValues(t); p.setValueAtTime(from, t); p.linearRampToValueAtTime(from - 900, t + .38); p.setValueAtTime(from, t + .5);
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(0, t + .09, .085);
    this.air = 0; this.lockUntil = performance.now() + 520;
  }
  setBend(c) { if (!this.locked) this.bend.offset.setTargetAtTime(c, this.now, .012); }
  setVibrato(c) { this.stickVib.gain.setTargetAtTime(c, this.now, .05); }
  setMute(m) { this.mute = m; if (!this.locked) this.lp.frequency.setTargetAtTime(this.cutoff(this.air), this.now, .02); }
  silence() { this.lockUntil = 0; this.setAir(0); this.setBend(0); this.setVibrato(0); }
}

/* Seção de harmonia: vozes sustentadas (gatilho) e ataques do acompanhamento */
export class Harmony {
  constructor(E, out) {
    const c = this.c = E.ctx; this.E = E;
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass';
    this.amp = c.createGain(); this.amp.gain.value = 0;
    this.trem = c.createGain(); this.tremLfo = c.createOscillator(); this.tremLfo.frequency.value = 6.2; this.tremDepth = c.createGain(); this.tremDepth.gain.value = 0;
    this.tremLfo.connect(this.tremDepth); this.tremDepth.connect(this.trem.gain); this.tremLfo.start();
    this.filter.connect(this.amp); this.amp.connect(this.trem); this.trem.connect(out);
    this.hitBus = c.createGain(); this.hitBus.connect(this.trem);
    this.out = out; this.voices = []; this.notes = [55, 59, 62, 65]; this.air = 0;
    this.setInstrument(cfg.harm);
  }
  makeOscs(f, I, dest, t, oneShot) {
    const c = this.c, made = [];
    if (I.fm) {
      const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), tine = c.createOscillator(), tg = c.createGain();
      car.frequency.value = f; mod.frequency.value = f; tine.frequency.value = f * 14;
      mod.connect(mg); mg.connect(car.frequency); tine.connect(tg); tg.connect(car.frequency); car.connect(dest);
      if (oneShot) { mg.gain.setValueAtTime(f * 2.6, t); mg.gain.setTargetAtTime(f * .45, t, .35); tg.gain.setValueAtTime(f * 1.2, t); tg.gain.setTargetAtTime(0, t, .03); }
      else { mg.gain.value = f * .7; tg.gain.value = 0; }
      made.push(car, mod, tine); return { oscs: made, setF: (ff, tt) => { car.frequency.setTargetAtTime(ff, tt, .04); mod.frequency.setTargetAtTime(ff, tt, .04); tine.frequency.setTargetAtTime(ff * 14, tt, .04); mg.gain.setTargetAtTime(ff * .7, tt, .04); } };
    }
    const w = this.E.wave(I.h), n = I.uni ? 2 : 1;
    for (let k = 0; k < n; k++) { const o = c.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = n === 2 ? (k ? I.uni : -I.uni) : 0; const g = c.createGain(); g.gain.value = 1 / n; o.connect(g); g.connect(dest); made.push(o); }
    return { oscs: made, setF: (ff, tt) => made.forEach(o => o.frequency.setTargetAtTime(ff, tt, .04)) };
  }
  setInstrument(id) {
    const I = this.I = HARM[id], t = this.c.currentTime;
    for (const v of this.voices) { v.oscs.forEach(o => { try { o.stop(); } catch (e) { /* já parado */ } }); v.g.disconnect(); }
    this.voices = this.notes.map(n => { const g = this.c.createGain(); g.gain.value = .25; g.connect(this.filter); const v = this.makeOscs(mtof(n), I, g, t, false); v.oscs.forEach(o => o.start()); v.g = g; return v; });
    this.filter.Q.value = I.q; this.tremDepth.gain.value = I.trem ? .18 : 0; this.trem.gain.value = I.trem ? .82 : 1;
    this.setAir(this.air);
  }
  setVoicing(notes) { this.notes = notes; const t = this.c.currentTime; this.voices.forEach((v, k) => v.setF(mtof(notes[k]), t)); }
  setAir(a) {
    this.air = a; const I = this.I, t = this.c.currentTime;
    this.amp.gain.setTargetAtTime(a * I.gain * 1.6, t, a > 0 ? Math.max(.02, I.att / 3) : Math.max(.04, I.rel / 3));
    this.filter.frequency.setTargetAtTime(I.cut[0] * Math.pow(I.cut[1] / I.cut[0], a), t, .03);
  }
  hit(notes, t, dur, vel) {
    const I = this.I, c = this.c;
    for (const n of notes) {
      const f = mtof(n), g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = I.q;
      const peak = I.gain * vel * .9, att = Math.max(.003, I.att * (I.hitDec ? .5 : 1));
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + att);
      if (I.hitDec) g.gain.setTargetAtTime(peak * (I.fm ? .0 : .25), t + att, I.hitDec / 3);
      g.gain.setTargetAtTime(.0001, t + Math.max(dur, att + .02), I.rel / 3);
      lp.frequency.setValueAtTime(I.cut[1], t); lp.frequency.setTargetAtTime(I.cut[0] * 1.6, t + att, I.fm ? .5 : .12);
      g.connect(lp); lp.connect(this.hitBus);
      const v = this.makeOscs(f, I, g, t, true);
      const end = t + dur + I.rel * 1.6 + .1;
      v.oscs.forEach(o => { o.start(t); o.stop(end); });
    }
  }
}

export class Engine {
  constructor() { this.ctx = null; this.ready = false; this.waves = new Map(); }
  wave(h) { const key = h.join(','); if (!this.waves.has(key)) { const re = new Float32Array(h.length + 1), im = new Float32Array(h.length + 1); h.forEach((a, i) => { im[i + 1] = a; }); this.waves.set(key, this.ctx.createPeriodicWave(re, im)); } return this.waves.get(key); }
  async resume() { if (this.ctx.state === 'running') return true; await Promise.race([this.ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 400))]); return this.ctx.state === 'running'; }
  async init() {
    if (this.ctx) return this.resume();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new Ctx({ latencyHint: 'interactive' });
    const len = ctx.sampleRate * 2, nb = ctx.createBuffer(1, len, ctx.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // Master: soma dos canais → corte de graves inaudíveis → volume geral → compressor e limitador → saída.
    // O volume geral fica ANTES do limitador: subir o fader nunca faz a saída passar de -1 dBFS.
    this.masterIn = ctx.createGain(); this.masterIn.gain.value = .7;   // folga: a soma dos quatro canais chega acima de 0 dB
    const sub = ctx.createBiquadFilter(); sub.type = 'highpass'; sub.frequency.value = 24; sub.Q.value = .6;
    this.master = ctx.createGain(); this.out = ctx.createGain();
    this.masterAn = ctx.createAnalyser(); this.masterAn.fftSize = 2048; this.mBuf = new Float32Array(2048);
    this.masterIn.connect(sub); sub.connect(this.master);
    // Reserva até o processador carregar (ou sem AudioWorklet): limitador nativo com o nível já reduzido,
    // porque ele soma ganho sozinho. Quando o processador próprio carrega, ele entra no lugar.
    this.dyn = ctx.createGain(); this.dyn.gain.value = .5;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .08;
    this.master.connect(this.dyn); this.dyn.connect(lim); lim.connect(this.out);
    this.out.connect(ctx.destination); this.out.connect(this.masterAn);
    try { this.recDest = ctx.createMediaStreamDestination(); this.out.connect(this.recDest); } catch (e) { this.recDest = null; }
    this.gr = 0; this.masterLoad = this.loadMaster();
    // efeitos
    this.revIn = ctx.createGain(); this.verb = ctx.createConvolver(); this.verb.buffer = this.makeIR(cfg.room); this.revRet = ctx.createGain();
    this.revIn.connect(this.verb); this.verb.connect(this.revRet); this.revRet.connect(this.masterIn);
    this.dlyIn = ctx.createGain(); this.dl = ctx.createDelay(2); this.dr = ctx.createDelay(2); this.fb = ctx.createGain(); this.fb.gain.value = .38;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200; const merge = ctx.createChannelMerger(2); this.dlyRet = ctx.createGain();
    this.dlyIn.connect(this.dl); this.dl.connect(merge, 0, 0); this.dl.connect(this.dr); this.dr.connect(merge, 0, 1); this.dr.connect(dlp); dlp.connect(this.fb); this.fb.connect(this.dl);
    merge.connect(this.dlyRet); this.dlyRet.connect(this.masterIn);
    // canais
    this.ch = { lead: new Channel(this, 'lead', 0), harm: new Channel(this, 'harm', -.12), bass: new Channel(this, 'bass', 0), drums: new Channel(this, 'drums', .04) };
    this.duetPan = ctx.createStereoPanner(); this.duetPan.pan.value = -.3; this.duetPan.connect(this.ch.lead.input);
    this.lead = new Lead(this, this.ch.lead.input, 1); this.lead2 = new Lead(this, this.duetPan, .55);
    this.harm = new Harmony(this, this.ch.harm.input);
    // Guitarra e violão tocam no canal do solo (é o instrumento de quem está no controle)
    this.guitar = new Guitar(this, this.ch.lead.input); this.guitar.setAmp(cfg.gtr); this.guitar.setTimbre(cfg.play === 'acoustic' ? cfg.acoustic : cfg.guitar);
    this.guitarLoad = this.guitar.load();
    this.kitFilter = ctx.createBiquadFilter(); this.kitFilter.type = 'lowpass'; this.kitFilter.Q.value = .5; this.kitFilter.connect(this.ch.drums.input);
    this.crush = ctx.createWaveShaper(); this.crush.connect(this.kitFilter);
    this.drumBus = ctx.createGain(); this.setKit(cfg.kit);
    this.bassBus = this.ch.bass.input;
    // fonte metálica para chimbal (6 ondas quadradas, estilo 808)
    this.metal = ctx.createGain(); const mbp = ctx.createBiquadFilter(); mbp.type = 'bandpass'; mbp.frequency.value = 10000; mbp.Q.value = .9;
    const mhp = ctx.createBiquadFilter(); mhp.type = 'highpass'; mhp.frequency.value = 7000;
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f * 1.0; const g = ctx.createGain(); g.gain.value = .18; o.connect(g); g.connect(mbp); o.start(); }
    mbp.connect(mhp); mhp.connect(this.metal);
    // Looper: grava o canal do solo depois do fader e toca no master
    this.loopOut = ctx.createGain(); this.loopOut.connect(this.masterIn); this.loopState = { layers: 0, recording: false, len: 0 };
    this.loopAn = ctx.createAnalyser(); this.loopAn.fftSize = 512; this.loopBuf = new Float32Array(512); this.loopOut.connect(this.loopAn);
    this.loopLoad = this.loadLooper();
    this.applyMix(); this.setDelayTime();
    this.ready = true;
    if (this.onReady) this.onReady();
    return this.resume();
  }
  async loadLooper() {
    try {
      await this.ctx.audioWorklet.addModule(new URL('./worklets/looper.js', import.meta.url));
      const node = new AudioWorkletNode(this.ctx, 'looper', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = e => { this.loopState = e.data; if (this.onLoop) this.onLoop(); };
      this.ch.lead.mute.connect(node); node.connect(this.loopOut); this.looper = node;
      return true;
    } catch (e) { return false; }
  }
  loopCmd(m) { if (this.looper) this.looper.port.postMessage(m); }
  /** Troca o limitador de reserva pelo processador próprio (worklets/master.js). */
  async loadMaster() {
    try {
      await this.ctx.audioWorklet.addModule(new URL('./worklets/master.js', import.meta.url));
      const node = new AudioWorkletNode(this.ctx, 'master', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = e => { this.gr = e.data; };
      this.master.disconnect(); this.master.connect(node); node.connect(this.out); this.masterNode = node;
      return true;
    } catch (e) { return false; }
  }
  get now() { return this.ctx.currentTime; }
  applyMix() {
    if (!this.ready && !this.ch) return;
    Object.values(this.ch).forEach(c => c.apply());
    const t = this.ctx.currentTime;
    this.revRet.gain.setTargetAtTime(cfg.mix.fx.rev / 100 * .9, t, .03);
    this.dlyRet.gain.setTargetAtTime(cfg.mix.fx.dly / 100 * .8, t, .03);
    this.master.gain.setTargetAtTime(faderGain(cfg.mix.master.v), t, .02);
    if (this.loopOut) this.loopOut.gain.setTargetAtTime(cfg.mix.loop.m ? 0 : faderGain(cfg.mix.loop.v), t, .02);
  }
  setDelayTime() { if (!this.dl) return; const s = clamp(60 / cfg.bpm * cfg.delayT, .05, 1.9); const t = this.ctx.currentTime; this.dl.delayTime.setTargetAtTime(s, t, .05); this.dr.delayTime.setTargetAtTime(s, t, .05); this.guitar.setTempo(cfg.bpm); }
  setKit(id) {
    const K = KITS[id]; this.kitFilter.frequency.value = K.lp;
    if (id === 'lofi') { const n = 4096, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.round(x * 24) / 24; } this.crush.curve = c; }
    else this.crush.curve = null;
    try { this.drumBus.disconnect(); } catch (e) { /* nada conectado */ }
    this.drumBus.connect(this.crush);
  }
  makeIR(room) {
    const c = this.ctx, sec = 1.1 + room / 100 * 2.6, sr = c.sampleRate, len = Math.floor(sr * sec), b = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let y = 0;
      for (let i = 0; i < len; i++) { const k = 1 - .82 * (i / len); y += k * ((Math.random() * 2 - 1) - y); d[i] = y * Math.pow(1 - i / len, 2.4) * (i < sr * .015 ? i / (sr * .015) : 1); }
      for (const [ms, g] of [[7, .5], [11, .42], [17, .36], [23, .3], [31, .26], [41, .2], [53, .16]]) { const i = Math.floor(sr * ms / 1000) + (ch ? 37 : 0); if (i < len) d[i] += (ch ? -g : g) * .8; }
    }
    return b;
  }
  setRoom(room) { if (this.ready) this.verb.buffer = this.makeIR(room); }
  levelLoop() { this.loopAn.getFloatTimeDomainData(this.loopBuf); let p = 0; for (const x of this.loopBuf) { const a = Math.abs(x); if (a > p) p = a; } return p; }
  levelMaster() { this.masterAn.getFloatTimeDomainData(this.mBuf); let p = 0; for (const x of this.mBuf) { const a = Math.abs(x); if (a > p) p = a; } return p; }
  /* utilitários de síntese */
  nz(t, dur, dest) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.connect(dest); s.start(t, Math.random() * 1.4, dur + .05); return s; }
  env(g, t, peak, decay, attack = .001) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay); }
  filt(type, f, q = .7) { const x = this.ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
  gain(v) { const g = this.ctx.createGain(); if (v != null) g.gain.value = v; return g; }
  osc(type, f, t, stop, dest) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(stop); return o; }
  drum(name, t, vel = 1) {
    if (!this.ready) return;
    const c = this.ctx, out = this.drumBus, kit = cfg.kit; t = Math.max(t ?? c.currentTime, c.currentTime);
    const metalHit = (peak, dec) => { const g = this.gain(); this.env(g, t, peak * vel, dec); this.metal.connect(g); g.connect(out); setTimeout(() => { try { this.metal.disconnect(g); } catch (e) { /* já desligado */ } }, (t - c.currentTime + dec + .2) * 1000); return g; };
    switch (name) {
      case 'kick': {
        const g = this.gain(), o = this.osc('sine', kit === 'tr808' ? 120 : 150, t, t + (kit === 'tr808' ? 1.2 : .55), g);   // pico abaixo de 1: o bumbo não fica empurrando o limitador
        o.frequency.exponentialRampToValueAtTime(kit === 'tr808' ? 46 : 44, t + (kit === 'tr808' ? .09 : .12));
        this.env(g, t, .9 * vel, kit === 'tr808' ? .95 : .4); g.connect(out);
        const hp = this.filt('highpass', 3200), g2 = this.gain(); this.env(g2, t, (kit === 'tr808' ? .08 : .2) * vel, .012); this.nz(t, .03, hp); hp.connect(g2); g2.connect(out);
        break;
      }
      case 'snare': {
        const hp = this.filt('highpass', kit === 'tr808' ? 1800 : 1200), bp = this.filt('bandpass', 2400, .6), g = this.gain();
        this.env(g, t, (kit === 'tr808' ? .5 : .7) * vel, kit === 'tr808' ? .14 : .18); this.nz(t, .25, hp); hp.connect(bp); bp.connect(g); g.connect(out);
        for (const [f, a] of kit === 'tr808' ? [[180, .4], [330, .3]] : [[200, .45]]) { const g2 = this.gain(); const o = this.osc('triangle', f, t, t + .25, g2); o.frequency.exponentialRampToValueAtTime(f * .78, t + .06); this.env(g2, t, a * vel, .1); g2.connect(out); }
        break;
      }
      case 'hatC': case 'hatO': {
        if (this.openHat) { this.openHat.gain.cancelScheduledValues(t); this.openHat.gain.setTargetAtTime(.0001, t, .008); this.openHat = null; }
        const open = name === 'hatO', g = metalHit(open ? .55 : .8, open ? .34 : .055);
        const hp = this.filt('highpass', kit === 'lofi' ? 3800 : 8000), g2 = this.gain(); this.env(g2, t, (open ? .12 : .2) * vel * (kit === 'lofi' ? 2.4 : 1), open ? .3 : kit === 'lofi' ? .07 : .04); this.nz(t, .4, hp); hp.connect(g2); g2.connect(out);
        if (open) this.openHat = g;
        break;
      }
      case 'tom': { const g = this.gain(), o = this.osc('sine', 150, t, t + .5, g); o.frequency.exponentialRampToValueAtTime(85, t + .22); this.env(g, t, .85 * vel, .34); g.connect(out); break; }
      case 'clap': {
        const bp = this.filt('bandpass', 1300, 1.2), g = this.gain(); g.gain.setValueAtTime(.0001, t);
        [0, .011, .022].forEach((dt, k) => { g.gain.setValueAtTime(.55 * vel, t + dt); g.gain.exponentialRampToValueAtTime(.05, t + dt + (k < 2 ? .009 : .002)); });
        g.gain.exponentialRampToValueAtTime(.0001, t + .19); this.nz(t, .22, bp); bp.connect(g); g.connect(out); break;
      }
      case 'shaker': { const hp = this.filt('highpass', kit === 'lofi' ? 3200 : 5200), g = this.gain(); this.env(g, t, .28 * vel * (kit === 'lofi' ? 1.6 : 1), .06, .012); this.nz(t, .1, hp); hp.connect(g); g.connect(out); break; }
      case 'crash': { metalHit(.35, 1.4); const hp = this.filt('highpass', 4500), g = this.gain(); this.env(g, t, .28 * vel, 1.4); this.nz(t, 1.5, hp); hp.connect(g); g.connect(out); break; }
      case 'rim': { const g = this.gain(); this.osc('triangle', 1750, t, t + .08, g); this.env(g, t, .32 * vel, .028); g.connect(out); const hp = this.filt('highpass', 3000), g2 = this.gain(); this.env(g2, t, .12 * vel, .01); this.nz(t, .03, hp); hp.connect(g2); g2.connect(out); break; }
    }
  }
  /** Clique do metrônomo: vai direto para a saída, sem passar pelo master nem pela gravação. */
  click(t, accent) {
    if (!this.ready) return;
    const c = this.ctx; t = Math.max(t, c.currentTime);
    if (!this.clickOut) { this.clickOut = this.gain(.32); this.clickOut.connect(c.destination); }
    const g = this.gain(), o = this.osc('sine', accent ? 1760 : 1320, t, t + .06, g);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(accent ? 1 : .6, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .05);
    g.connect(this.clickOut); return o;
  }
  bass(m, t, dur, vel = 1) {
    const c = this.ctx, f = mtof(m), id = cfg.bass, g = this.gain(), lp = this.filt('lowpass', 900, 1); lp.connect(g); g.connect(this.bassBus);
    const end = t + dur + .35;
    if (id === 'upright') {
      const o = this.osc('sine', f * 1.01, t, end, lp); o.frequency.setTargetAtTime(f, t, .03);
      const g2 = this.gain(.45); this.osc('triangle', f, t, end, g2); g2.connect(lp);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.95 * vel, t + .006); g.gain.setTargetAtTime(.45 * vel, t + .01, .12); g.gain.setTargetAtTime(.0001, t + dur, .05);
      const th = this.filt('bandpass', 160, 1.5), tg = this.gain(); this.env(tg, t, .25 * vel, .05); this.nz(t, .06, th); th.connect(tg); tg.connect(g);
    } else if (id === 'electric') {
      lp.Q.value = 1.6; lp.frequency.setValueAtTime(2200, t); lp.frequency.setTargetAtTime(650, t, .08);
      this.osc('sawtooth', f, t, end, lp); const g2 = this.gain(.5); this.osc('square', f / 2, t, end, g2); g2.connect(lp);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.7 * vel, t + .004); g.gain.setTargetAtTime(.55 * vel, t + .01, .2); g.gain.setTargetAtTime(.0001, t + dur, .04);
    } else {
      lp.Q.value = 7; lp.frequency.setValueAtTime(3200, t); lp.frequency.setTargetAtTime(380, t, .09);
      this.osc('square', f, t, end, lp); const g2 = this.gain(.7); this.osc('sine', f / 2, t, end, g2); g2.connect(g);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.55 * vel, t + .005); g.gain.setTargetAtTime(.45 * vel, t + .01, .2); g.gain.setTargetAtTime(.0001, t + dur, .04);
    }
  }
}

/** Instância única do motor. */
export const E = new Engine();
