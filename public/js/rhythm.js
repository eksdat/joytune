// Agendador do ritmo: bateria, baixo e acompanhamento marcados no relógio do áudio.
// Recebe o estado harmônico por injeção (music), sem depender da camada de cima.
import { pc12 } from './util.js';
import { voiceChord } from './theory.js';
import { STYLES } from './sounds.js';
import { cfg } from './config.js';

export class Rhythm {
  constructor(E, music) { this.E = E; this.music = music; this.on = false; this.timer = 0; this.beats = []; this.progPos = -1; this.bar = 0; }
  /** Começa o ritmo; at: hora exata do primeiro tempo no relógio do áudio (contagem antes de gravar). */
  start(at) { if (this.on || !this.E.ready) return; this.on = true; this.step = 0; this.progPos = -1; this.bar = 0; this.barStart = Math.max(at || 0, this.E.now + .08); this.timer = setInterval(() => this.tick(), 25); this.tick(); }
  /** Hora (relógio do áudio) do próximo começo de compasso. */
  nextBar() { const bar = 4 * 60 / cfg.bpm; let t = this.barStart; while (t < this.E.now + .05) t += bar; return t; }
  stop() { this.on = false; clearInterval(this.timer); }
  stepTime(s) { const beat = 60 / cfg.bpm, sw = cfg.swing, b = Math.floor(s / 4), r = s % 4; return this.barStart + (b + [0, sw / 2, sw, sw + (1 - sw) / 2][r]) * beat; }
  tick() {
    if (!this.on) return;
    const now = this.E.now, ahead = now + .12;
    for (let g = 0; g < 64; g++) {
      const t = this.stepTime(this.step); if (t > ahead) break;
      if (t >= now - .03) this.play(this.step, t);
      this.step++; if (this.step >= 16) { this.step = 0; this.bar++; this.barStart += 4 * 60 / cfg.bpm; }
    }
  }
  play(step, t) {
    const st = STYLES[cfg.style], beat = 60 / cfg.bpm, stepDur = beat / 4;
    let ch = this.music.chord(), voicing = this.music.voicing();
    const prog = this.music.prog();
    if (step === 0 && cfg.jam) {
      this.progPos = (this.progPos + 1) % prog.length; const slot = prog[this.progPos];
      ch = this.music.chordAt(slot); voicing = voiceChord(ch, this.music.voicing(), cfg.ext);
      setTimeout(() => { if (this.on && cfg.jam) this.music.jamChord(slot); }, Math.max(0, (t - this.E.now) * 1000));
    }
    // Acorde escolhido no stick com "trocar no tempo": entra no próximo tempo, junto com o ritmo
    if (step % 4 === 0 && !cfg.jam) {
      const ps = this.music.pending();
      if (ps != null) { ch = this.music.chordAt(ps); voicing = voiceChord(ch, voicing, cfg.ext); setTimeout(() => this.music.applyPending(ps), Math.max(0, (t - this.E.now) * 1000)); }
    }
    const next = cfg.jam ? this.music.chordAt(prog[(this.progPos + 1) % prog.length]) : ch;
    if (cfg.metro && step % 4 === 0) this.E.click(t, step === 0);
    this.music.strumAt(step, t, ch);
    for (const [name, pat] of Object.entries(st.p)) { const c = pat[step]; const hv = .9 + Math.random() * .14; if (c === 'x') this.E.drum(name, t, hv); else if (c === 'o') this.E.drum(name, t, .45 * hv); }
    const root = 36 + pc12(ch.rootPc - 36);
    if (st.walk) {
      if (step % 4 === 0) {
        const b = step / 4, nr = 36 + pc12(next.rootPc - 36);
        const line = [root, root + ch.iv[this.bar % 2 ? 1 : 2], root + ch.iv[2] + (this.bar % 2 ? 0 : 2), (next.rootPc !== ch.rootPc ? nr + (nr > root + 6 ? -1 : 1) : root + ch.iv[3] - 12)];
        let n = line[b]; while (n > 50) n -= 12; while (n < 33) n += 12;
        this.E.bass(n, t, beat * .88, b === 0 ? 1 : .85);
      }
    } else {
      for (const [s, tone, oct, len] of st.bass) if (s === step) this.E.bass(root + ch.iv[tone] + 12 * oct, t, stepDur * len * .95);
    }
    if (cfg.comp) for (const [s, len, vel] of st.comp) if (s === step) this.E.harm.hit(voicing, t, stepDur * len * .9, vel);
    if (step % 4 === 0) { this.beats.push({ t, n: step / 4 }); if (this.beats.length > 8) this.beats.shift(); }
  }
  nextSlot() { const prog = this.music.prog(); return prog[(this.progPos + 1) % prog.length]; }
}
