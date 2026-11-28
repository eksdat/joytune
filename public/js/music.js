// Camada musical: transforma o controle virtual em música (notas, fôlego, acordes, bateria)
// e conduz o motor de áudio. Avisa a interface por eventos; nunca desenha.
import { clamp, lerp, pc12 } from './util.js';
import { SCALES, CHORD_SETS, chordFor, voiceChord } from './theory.js';
import { LEAD, HARM, BASS, KITS, STYLES, STRINGS, PLAY_MODES } from './sounds.js';
import { playShape } from './fretboard.js';
import { BTN_ACTIONS } from './mapping.js';
import { cfg, save, clone } from './config.js';
import { E } from './audio.js';
import { Rhythm } from './rhythm.js';
import { P, hooks, getPad, padLost, normalize, mergeTouch, bVal, bDown, bStick, kbDown, kbAnalog, kbExpr, KB_HIT, TRIG, trigCurve, observeTriggers, deadzone, cal, calStep, learn, learnStep, bindLabel } from './input.js';
import { toggleRecord, rec } from './recorder.js';
import { say, changed } from './bus.js';

/* ---------- Harmonia: os oito acordes do stick no tom, escala e conjunto escolhidos ---------- */
/** Acorde de uma posição do anel (0 a 7, ↑ no sentido horário). */
export const chordAt = slot => chordFor(slot, cfg.key, cfg.scale, cfg.chords);
/** Posições do anel que a Jam percorre, um acorde por compasso. */
export const progSlots = () => STYLES[cfg.style].prog;
/** Posições do anel com acorde, na ordem das teclas 1 a 8: primeiro as direções principais. */
export const ringSlots = () => [0, 2, 4, 6, 1, 3, 5, 7];

export const S = {
  chordSlot: 0, chord: chordAt(0), voicing: null, noteIdx: null, leadMidi: null, duetMidi: null, sounding: false,
  air: 0, rt: 0, sec: 0, reg: false, held: [], fallBlock: false, bend: 0, vib: 0, mute: 0, prev: {}, resync: true, combo: false,
  chordAxes: [0, 0], vpad: null, keyboardMode: false, played: false,
  strum: null,   // guitarra/violão: última batida ou corda { dir, vel, t, name }
  pending: null, // acorde escolhido que entra no próximo tempo (trocar no tempo)
  autoLvl: 0,    // pressão do RT na batida automática
};
S.voicing = voiceChord(S.chord, null, cfg.ext);

/** Último parâmetro alterado, para a faixa "Agora" da interface. */
export const readout = { label: '', value: '', t: 0 };
export function param(label, value) { readout.label = label; readout.value = value; readout.t = performance.now(); }
const pct = v => `${Math.round(v * 100)}%`;
const DRUM_NAMES = { kick: 'Bumbo', snare: 'Caixa', hatC: 'Chimbal', hatO: 'Chimbal aberto', tom: 'Tom', clap: 'Palma', shaker: 'Shaker', crash: 'Prato' };

export const R = new Rhythm(E, { chord: () => S.chord, voicing: () => S.voicing, chordAt, prog: progSlots, jamChord: slot => setChordSlot(slot, true),
  pending: () => S.pending, applyPending: slot => { if (S.pending === slot) { S.pending = null; applySlot(slot); } }, strumAt: (step, t, ch) => strumAt(step, t, ch) });
hooks.release = () => releaseAll();
hooks.resync = () => { S.resync = true; };
E.onReady = () => { E.harm.setVoicing(S.voicing); S.resync = true; };

/* ---------- Notas e acordes ---------- */
export function leadMidi(k, reg) {
  const base = LEAD[cfg.inst].base;
  if (cfg.mode === 'chord') { const ch = S.chord, root = base + pc12(ch.rootPc - base); return root + ch.iv[k] + (reg ? 12 : 0); }
  const s = SCALES[cfg.scale].steps, d = k + (reg ? 4 : 0), tonic = base + pc12(cfg.key - base);
  return tonic + s[d % 7] + 12 * Math.floor(d / 7);
}
function duetOf(m) {
  if (cfg.duet === 'off') return null;
  if (cfg.duet === 'octave') return m - 12;
  const pcs = cfg.mode === 'chord' ? new Set(S.chord.iv.map(i => pc12(S.chord.rootPc + i))) : new Set(SCALES[cfg.scale].steps.map(s => pc12(cfg.key + s)));
  const steps = cfg.mode === 'chord' ? (cfg.duet === 'third' ? 1 : 2) : (cfg.duet === 'third' ? 2 : 5);
  let n = m, c = 0; while (c < steps && n > m - 24) { n--; if (pcs.has(pc12(n))) c++; }
  return n;
}
function leadsNote(m, legato) { E.lead.setNote(m, legato); const d = duetOf(m); S.duetMidi = d; if (d != null) E.lead2.setNote(d, legato); }
function leadsAir(a) { E.lead.setAir(a); E.lead2.setAir(S.duetMidi != null ? a : 0); }
function pressNote(k) {
  const m = leadMidi(k, S.reg); S.fallBlock = false;
  if (S.sounding) { if (S.noteIdx === k && S.leadMidi === m) { E.lead.articulate(); E.lead2.articulate(); } else leadsNote(m, true); }
  S.noteIdx = k; S.leadMidi = m;
}
export function setChordSlot(idx, auto) {
  if (!auto && cfg.jam && R.on) { cfg.jam = false; save(); changed('transport'); say(`Acorde escolhido no stick: a Jam foi desligada. ${bindLabel(cfg.map.jam)} liga de novo.`); }
  if (idx === S.chordSlot && !auto) { S.pending = null; return; }
  // Com o ritmo tocando, o acorde novo espera o próximo tempo: a troca cai sempre no tempo, mesmo com o dedo adiantado
  if (!auto && cfg.quant && R.on) { S.pending = idx; return; }
  applySlot(idx);
}
function applySlot(idx) {
  S.pending = null; S.chordSlot = idx; S.chord = chordAt(idx); S.voicing = voiceChord(S.chord, S.voicing, cfg.ext);
  if (E.ready) E.harm.setVoicing(S.voicing);
}
function handleChordStick(x, y) {
  S.chordAxes = [x, y]; if (Math.hypot(x, y) < .6) return;
  let ang = Math.atan2(x, -y) * 180 / Math.PI; if (ang < 0) ang += 360;
  // Setores largos (60°) para os quatro acordes mais usados em ↑ → ↓ ←, estreitos (30°) nas diagonais:
  // quem está começando acerta os principais mesmo com o stick torto.
  const cur = S.chordSlot, dist = a => Math.abs(((ang - a) % 360 + 540) % 360 - 180);
  if (dist(cur * 45) < (cur % 2 ? 15 : 30) + 8) return;   // histerese: não troca na divisa
  const c = Math.round(ang / 90) % 4, slot = dist(c * 90) <= 30 ? c * 2 : (Math.floor(ang / 90) % 4) * 2 + 1;
  if (slot !== cur) setChordSlot(slot, false);
}
export function releaseAll() {
  if (E.ready) { E.lead.silence(); E.lead2.silence(); E.harm.setAir(0); E.guitar.setBend(0); E.guitar.setVibrato(0); E.guitar.setMute(0); }
  TRIG_STRUM.down.armed = TRIG_STRUM.up.armed = true;
  Object.assign(S, { sounding: false, air: 0, rt: 0, sec: 0, held: [], bend: 0, vib: 0, mute: 0, resync: true, combo: false });
}

/* ---------- Leitura → música (chamado ~250 vezes por segundo) ---------- */
export function poll() {
  const t0 = performance.now(); if (P.lastPoll) P.pollDt = lerp(P.pollDt, Math.min(t0 - P.lastPoll, 50), .05); P.lastPoll = t0;
  const gp = getPad();
  if (!gp && P.seen) { padLost(); releaseAll(); }
  if (gp) P.seen = true;
  if (cal.active) { calStep(gp); S.vpad = gp ? normalize(gp) : null; return; }
  const pv = gp ? normalize(gp) : null; observeTriggers(pv);
  const vp = mergeTouch(pv); S.vpad = vp;
  if (learn.active) { learnStep(vp); return; }
  if (!E.ready || E.ctx.state !== 'running') return;
  const map = cfg.map, now = {};
  for (const id of BTN_ACTIONS) now[id] = bDown(vp, map[id]) || kbDown(id);
  if (S.resync) { S.prev = now; S.resync = false; return; }
  const prev = S.prev, edge = id => now[id] && !prev[id], rel = id => !now[id] && prev[id];
  // Sistema: a combinação ritmo + instrumento grava; sozinhos, agem ao soltar para não disparar junto.
  if (now.rhythm && now.mode && !S.combo) { S.combo = true; startRecording(); }
  if (rel('rhythm') && !S.combo) toggleRhythm();
  if (rel('mode') && !S.combo) nextInstrument();
  if (!now.rhythm && !now.mode) S.combo = false;
  if (edge('record')) startRecording();
  if (edge('loop')) loopRecord();
  if (edge('jam')) toggleJam();
  // Bateria
  const bank2 = now.drumBank;
  const hit = name => { E.drum(name); param('Bateria', DRUM_NAMES[name]); };
  if (edge('kick')) hit(bank2 ? 'tom' : 'kick');
  if (edge('snare')) hit(bank2 ? 'clap' : 'snare');
  if (edge('hatC')) hit(bank2 ? 'shaker' : 'hatC');
  if (edge('hatO')) hit(bank2 ? 'crash' : 'hatO');
  // Harmonia
  const cs = bStick(vp, map.chordStick); handleChordStick(cs[0], cs[1]);
  if (isStrings()) { stringsPoll(vp, now, edge, t0); S.prev = now; KB_HIT.clear(); return; }
  const sec = trigCurve(Math.max(bVal(vp, map.airSection), kbAnalog('airSection')));
  if (Math.abs(sec - S.sec) > .004) { E.harm.setAir(sec); S.sec = sec; if (sec > .02) param('Seção de harmonia', pct(sec)); }
  // Expressão
  let ex = deadzone(bStick(vp, map.exprStick), .12); const kx = kbExpr(); if (kx[0] || kx[1]) ex = kx;
  const bend = Math.round(ex[0] * 200), vib = ex[1] < 0 ? -ex[1] * 55 : 0, mute = ex[1] > 0 ? ex[1] : 0;
  if (Math.abs(bend - S.bend) > 1 || !Number.isFinite(S.bend)) {
    E.lead.setBend(bend); E.lead2.setBend(bend); S.bend = bend;
    if (Math.abs(bend) > 8) param('Curva de altura', `${bend > 0 ? '+' : '−'}${(Math.abs(bend) / 100).toFixed(1).replace('.', ',')} semitom`);
  }
  if (Math.abs(vib - S.vib) > .5) { E.lead.setVibrato(vib); E.lead2.setVibrato(vib); S.vib = vib; if (vib > 3) param('Vibrato', pct(vib / 55)); }
  if (Math.abs(mute - S.mute) > .01) { E.lead.setMute(mute); E.lead2.setMute(mute); S.mute = mute; if (mute > .05) param('Abafado', pct(mute)); }
  // Melodia
  const rt = trigCurve(Math.max(bVal(vp, map.airLead), kbAnalog('airLead'))); S.reg = now.register; S.rt = rt;
  if (edge('register')) param('Oitava', 'acima');
  for (let k = 0; k < 4; k++) {
    const id = 'note' + (k + 1);
    if (edge(id)) { S.held = S.held.filter(x => x !== k); S.held.push(k); pressNote(k); }
    if (rel(id)) { S.held = S.held.filter(x => x !== k); if (S.noteIdx === k && S.held.length) S.noteIdx = S.held[S.held.length - 1]; }
  }
  if (edge('fall') && S.sounding) {
    const fb = Number.isFinite(S.bend) ? S.bend : 0; E.lead.fall(fb); E.lead2.fall(fb); S.sounding = false; S.fallBlock = true;
    param('Queda', 'a nota cai e some'); setTimeout(() => { S.bend = NaN; }, 540);
  }
  const air = S.held.length ? lerp(.5, 1, rt) : rt;
  if (S.noteIdx != null) { const m = leadMidi(S.noteIdx, S.reg); if (m !== S.leadMidi) { if (S.sounding) leadsNote(m, true); S.leadMidi = m; } }
  if (S.fallBlock) { if (air === 0) S.fallBlock = false; }
  else if (air > 0 && S.noteIdx != null) {
    if (!S.sounding) { leadsNote(S.leadMidi, false); leadsAir(air); S.sounding = true; S.played = true; }
    else if (Math.abs(air - S.air) > .004) leadsAir(air);
  } else if (S.sounding) { leadsAir(0); S.sounding = false; }
  S.air = (S.sounding || S.fallBlock) ? air : 0;
  S.prev = now; KB_HIT.clear();
}

/* ---------- Guitarra e violão ---------- */
export const isStrings = () => cfg.play !== 'melody';
export const stringTimbre = () => (cfg.play === 'acoustic' ? cfg.acoustic : cfg.guitar);
/** Forma do acorde atual no braço; com o botão de forma aguda (RB) apertado, a forma mais alta. */
export const currentShape = () => playShape(S.chord, S.reg, cfg.gtr.capo, cfg.gtr.tuning);
/** Aplica amplificador, pedais e velocidade da batida da guitarra/violão. */
export function applyGuitar() { if (E.ready) E.guitar.setAmp(cfg.gtr); }
const TRIG_STRUM = { down: { v: 0, armed: true, hist: [] }, up: { v: 0, armed: true, hist: [] }, t: 0 };
/** Batida para baixo (RT) ou para cima (LT). */
export function strum(dir, vel) {
  const sh = currentShape(); E.guitar.strum(sh.notes, dir, vel);
  S.strum = { dir, vel, t: performance.now(), name: S.chord.name }; S.played = true;
  param(dir === 'down' ? 'Batida para baixo' : 'Batida para cima', pct(vel));
}
/** Uma corda da forma atual (0 = 6ª, a mais grave). Corda abafada na forma não soa. */
export function pluckString(s, vel) {
  const sh = currentShape(), m = sh.notes[s]; if (m == null) return false;
  E.guitar.pluck(s, m, vel); S.strum = { dir: 'pick', vel, t: performance.now(), name: S.chord.name, s }; S.played = true;
  return true;
}
/** Dedilhado nos quatro botões, como os dedos: polegar no bordão, indicador na 3ª, médio na 2ª, anelar na 1ª. */
export function fingerString(k) {
  const sh = currentShape(), on = [0, 1, 2, 3, 4, 5].filter(s => sh.notes[s] != null);
  const want = [on[0], 3, 4, 5][k];
  return sh.notes[want] != null ? want : ([...on].reverse().find(s => s <= want) ?? on[on.length - 1]);
}
/**
  Gatilho como palheta: dispara ao passar de 45% do curso e arma de novo abaixo de 20%.
  Força pela velocidade do gatilho, medida nos últimos 30 ms (o controle manda o valor em degraus, não liso).
*/
function trigStrum(st, depth, now, dir) {
  const h = st.hist; h.push([now, depth]); while (h.length > 2 && now - h[0][0] > 30) h.shift();
  if (st.armed && depth >= .45) {
    st.armed = false;
    const [t0, d0] = h[0], rate = (depth - d0) / Math.max((now - t0) / 1000, .008);
    // gatilho digital ou teclado chegam de uma vez: força fixa (a do gatilho digital nos ajustes)
    const vel = depth - st.v >= .4 ? (TRIG.digital ? cfg.trig.digital / 100 : clamp(depth, .55, .9)) : clamp(.3 + rate / 30, .3, 1);
    strum(dir, vel);
  } else if (!st.armed && depth < .2) st.armed = true;
  st.v = depth;
}
/** Batida automática: com o ritmo tocando, segurar o RT faz a mão seguir o padrão do estilo, no tempo. A pressão dá a força. */
export const autoStrumOn = () => isStrings() && cfg.autoStrum && R.on;
function strumAt(step, t, ch) {
  if (!autoStrumOn() || S.autoLvl < .12) return;
  const c = (STYLES[cfg.style].strum || '')[step]; if (!c || c === '.') return;
  const dir = c === 'D' || c === 'd' ? 'down' : 'up', vel = (c === c.toUpperCase() ? 1 : .6) * (.35 + .65 * S.autoLvl);
  E.guitar.strum(playShape(ch, S.reg, cfg.gtr.capo, cfg.gtr.tuning).notes, dir, vel, t);
  setTimeout(() => { S.strum = { dir, vel, t: performance.now(), name: ch.name }; S.played = true; }, Math.max(0, (t - E.now) * 1000));
}
function stringsPoll(vp, now, edge, t0) {
  const map = cfg.map;
  S.reg = now.register; if (edge('register')) param('Forma', 'aguda, mais alto no braço');
  const rt = trigCurve(Math.max(bVal(vp, map.airLead), kbAnalog('airLead')));
  if (autoStrumOn()) { if (rt > .12 && S.autoLvl <= .12) param('Batida automática', `${STYLES[cfg.style].label}, segue o ritmo`); S.autoLvl = rt; TRIG_STRUM.down.armed = rt < .2; }
  else { S.autoLvl = 0; trigStrum(TRIG_STRUM.down, rt, t0, 'down'); }
  trigStrum(TRIG_STRUM.up, trigCurve(Math.max(bVal(vp, map.airSection), kbAnalog('airSection'))), t0, 'up');
  for (let k = 0; k < 4; k++) if (edge('note' + (k + 1))) { const s = fingerString(k); pluckString(s, .75); param('Dedilhado', `${['bordão', '3ª corda', '2ª corda', '1ª corda'][k]}`); }
  if (edge('fall')) { E.guitar.choke(); S.strum = null; param('Abafar', 'todas as cordas'); }
  // Expressão: lados curvam a afinação, cima faz vibrato, baixo abafa com a mão
  let ex = deadzone(bStick(vp, map.exprStick), .12); const kx = kbExpr(); if (kx[0] || kx[1]) ex = kx;
  const bend = Math.round(ex[0] * 200), vib = ex[1] < 0 ? -ex[1] * 30 : 0, mute = ex[1] > 0 ? ex[1] : 0;
  if (Math.abs(bend - S.bend) > 1 || !Number.isFinite(S.bend)) { E.guitar.setBend(bend); S.bend = bend; if (Math.abs(bend) > 8) param('Curva de altura', `${bend > 0 ? '+' : '−'}${(Math.abs(bend) / 100).toFixed(1).replace('.', ',')} semitom`); }
  if (Math.abs(vib - S.vib) > .5) { E.guitar.setVibrato(vib); S.vib = vib; if (vib > 2) param('Vibrato', pct(vib / 30)); }
  if (Math.abs(mute - S.mute) > .01) { E.guitar.setMute(mute); S.mute = mute; if (mute > .05) param('Abafado com a mão', pct(mute)); }
  // Força da última batida, caindo devagar (medidor da faixa Agora)
  S.air = S.strum ? S.strum.vel * Math.exp(-(performance.now() - S.strum.t) / 420) : 0;
}
/** Troca entre Melodia, Guitarra e Violão. */
export function setPlay(mode) {
  if (!PLAY_MODES[mode] || mode === cfg.play) return;
  releaseAll(); cfg.play = mode; S.strum = null;
  if (E.ready && isStrings()) E.guitar.setTimbre(stringTimbre());
  save(); changed('play'); param('Você toca', PLAY_MODES[mode]);
}

/* ---------- Ações ---------- */
const LEAD_ORDER = Object.keys(LEAD);
export function nextInstrument() {
  if (isStrings()) { const ids = Object.keys(STRINGS).filter(k => STRINGS[k].play === cfg.play), i = ids.indexOf(stringTimbre()); setVoice('lead', ids[(i + 1) % ids.length]); return; }
  const i = LEAD_ORDER.indexOf(cfg.inst); setVoice('lead', LEAD_ORDER[(i + 1) % LEAD_ORDER.length]);
}
/** Troca o timbre de um canal: 'lead', 'harm', 'bass' ou 'drums'. */
export function setVoice(ch, id) {
  if (ch === 'lead' && STRINGS[id]) { cfg[STRINGS[id].play] = id; if (E.ready && STRINGS[id].play === cfg.play) E.guitar.setTimbre(id); param(PLAY_MODES[STRINGS[id].play], STRINGS[id].label); }
  else if (ch === 'lead' && LEAD[id]) { cfg.inst = id; if (E.ready) { E.lead.setInstrument(id); E.lead2.setInstrument(id); } if (S.noteIdx != null) S.leadMidi = null; param('Solo', LEAD[id].label); }
  else if (ch === 'harm' && HARM[id]) { cfg.harm = id; if (E.ready) E.harm.setInstrument(id); param('Harmonia', HARM[id].label); }
  else if (ch === 'bass' && BASS[id]) { cfg.bass = id; param('Baixo', BASS[id].label); }
  else if (ch === 'drums' && KITS[id]) { cfg.kit = id; if (E.ready) E.setKit(id); param('Bateria', KITS[id].label); }
  else return;
  save(); changed('mixer');
}
/** Liga o ritmo; o looper volta a tocar alinhado ao primeiro tempo. */
function rhythmStart(at) { R.start(at); if (E.ready) E.loopCmd({ cmd: 'realign', at: Math.round(R.barStart * E.ctx.sampleRate) }); }
function rhythmStop() { R.stop(); if (E.ready) E.loopCmd({ cmd: 'pause' }); if (S.pending != null) applySlot(S.pending); }
export function toggleRhythm() { if (!E.ready) return; if (R.on) rhythmStop(); else rhythmStart(); changed('transport'); }
/* ---------- Looper ---------- */
/**
  Grava uma camada do que você toca, alinhada ao próximo compasso, com o tamanho escolhido (1, 2 ou 4 compassos).
  Sem ritmo tocando, o ritmo começa junto. Apertar de novo antes de começar cancela.
*/
export function loopRecord() {
  if (!E.ready || !E.looper) { say('O looper precisa de um navegador com AudioWorklet (Chrome, Edge, Safari ou Firefox atuais).'); return; }
  const st = E.loopState;
  if (st.recording) { E.loopCmd({ cmd: 'cancel' }); param('Looper', 'gravação cancelada'); return; }
  if (st.layers >= 8) { say('O looper guarda até 8 camadas. Desfaça uma para gravar outra.'); return; }
  if (!R.on) { rhythmStart(); changed('transport'); }
  const sr = E.ctx.sampleRate, len = st.layers ? st.len : Math.round(cfg.loopBars * 4 * 60 / cfg.bpm * sr);
  E.loopCmd({ cmd: 'rec', at: Math.round(R.nextBar() * sr), len });
  param('Looper', st.layers ? `camada ${st.layers + 1} a partir do próximo compasso` : `grava ${cfg.loopBars === 1 ? '1 compasso' : `${cfg.loopBars} compassos`} a partir do próximo`);
}
export function loopUndo() { if (!E.ready) return; const n = E.loopState.layers; E.loopCmd({ cmd: 'undo' }); param('Looper', E.loopState.recording ? 'gravação cancelada' : n ? `camada ${n} desfeita` : 'vazio'); }
export function loopClear() { if (!E.ready) return; E.loopCmd({ cmd: 'clear' }); param('Looper', 'loop apagado'); }
/** O loop tem o tamanho do andamento em que foi gravado: mudar o andamento apaga o loop, avisando. */
function loopTempoGuard() { if (E.ready && (E.loopState.layers || E.loopState.recording)) { E.loopCmd({ cmd: 'clear' }); say('Loop apagado: ele foi gravado em outro andamento.'); } }

/** Liga e desliga o metrônomo (clique em cada tempo, fora da gravação). */
export function toggleMetro() { cfg.metro = !cfg.metro; save(); changed('transport'); param('Metrônomo', cfg.metro ? 'ligado (toca com o ritmo)' : 'desligado'); }
/**
  Gravar. Com o ritmo parado e a contagem ligada: um compasso de metrônomo, e a gravação e o ritmo começam juntos
  no primeiro tempo. Com o ritmo tocando, grava na hora.
*/
export async function startRecording() {
  if (rec.mr || S.counting) { if (S.counting) { clearTimeout(S.counting); S.counting = 0; say('Contagem cancelada.'); return; } toggleRecord(); return; }
  if (!E.ready) await E.init();
  if (R.on || !cfg.countIn || !E.ready) { toggleRecord(); return; }
  const beat = 60 / cfg.bpm, t0 = E.now + .12;
  for (let b = 0; b < 4; b++) E.click(t0 + b * beat, b === 0);
  const at = t0 + 4 * beat;
  param('Contagem', '1, 2, 3, 4'); say(`Contagem: 1, 2, 3, 4 a ${cfg.bpm} BPM. Grava no próximo tempo.`);
  S.counting = setTimeout(() => { S.counting = 0; rhythmStart(at); changed('transport'); toggleRecord(); }, Math.max(0, (at - E.now) * 1000 - 30));
}
export function toggleJam() {
  cfg.jam = !cfg.jam; save();
  if (cfg.jam && E.ready && !R.on) rhythmStart();
  changed('transport');
  say(cfg.jam ? 'Jam ligada: os acordes seguem o ritmo.' : 'Jam desligada: os acordes ficam no stick esquerdo.');
}
/**
  Troca o estilo do ritmo: andamento, balanço e os timbres que combinam com ele (bateria, baixo e harmonia).
  Devolve como estava antes, para o botão Desfazer.
*/
export function setStyle(id) {
  if (!STYLES[id] || id === cfg.style) return null; const st = STYLES[id];
  const before = { style: cfg.style, bpm: cfg.bpm, swing: cfg.swing, kit: cfg.kit, bass: cfg.bass, harm: cfg.harm };
  if (st.bpm !== cfg.bpm) loopTempoGuard();
  Object.assign(cfg, { style: id, bpm: st.bpm, swing: st.swing }, st.sound); R.progPos = -1;
  if (E.ready) { E.setKit(cfg.kit); E.harm.setInstrument(cfg.harm); E.setDelayTime(); }
  save(); changed('transport'); changed('mixer'); param('Estilo', `${st.label}, ${st.bpm} BPM`);
  return before;
}
/** Volta ao estilo e timbres de antes (Desfazer). */
export function restoreStyle(before) {
  Object.assign(cfg, before); R.progPos = -1;
  if (E.ready) { E.setKit(cfg.kit); E.harm.setInstrument(cfg.harm); E.setDelayTime(); }
  save(); changed('transport'); changed('mixer');
}
/** Conjunto de acordes do stick: simples, com sétima ou power chords. */
export function setChordSet(id) {
  if (!CHORD_SETS[id] || id === cfg.chords) return;
  cfg.chords = id; harmonyChanged(); param('Acordes', CHORD_SETS[id]);
}
const taps = [];
export function tapTempo() {
  const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps.length = 0; taps.push(t); if (taps.length > 5) taps.shift();
  if (taps.length >= 3) { const iv = []; for (let i = 1; i < taps.length; i++) iv.push(taps[i] - taps[i - 1]); setBpm(60000 / (iv.reduce((a, b) => a + b, 0) / iv.length)); }
}
export function setBpm(v) { const nb = clamp(Math.round(v), 60, 180); if (nb !== cfg.bpm) loopTempoGuard(); cfg.bpm = nb; save(); E.setDelayTime(); changed('transport'); param('Andamento', `${cfg.bpm} BPM`); }
/** Depois de mudar tom, escala ou 9ª: recalcula o acorde atual. */
export function harmonyChanged() { S.chord = chordAt(S.chordSlot); S.voicing = voiceChord(S.chord, S.voicing, cfg.ext); if (E.ready) E.harm.setVoicing(S.voicing); save(); changed('harmony'); }
/** Depois de trocar a configuração inteira (link ou arquivo): reaplica no motor. */
export function applyEngine() {
  S.chord = chordAt(S.chordSlot); S.voicing = voiceChord(S.chord, S.voicing, cfg.ext);
  if (!E.ready) return;
  E.lead.setInstrument(cfg.inst); E.lead2.setInstrument(cfg.inst); E.harm.setInstrument(cfg.harm); E.guitar.setAmp(cfg.gtr); E.guitar.setTimbre(stringTimbre()); E.setKit(cfg.kit); E.applyMix(); E.setDelayTime(); E.setRoom(cfg.room);
  E.harm.setVoicing(S.voicing);
}
/** Muda a segunda voz e reaplica na nota que estiver soando. */
export function setDuet(v) { cfg.duet = v; save(); if (S.sounding && S.leadMidi != null) { leadsNote(S.leadMidi, true); leadsAir(S.air); } }

/* ---------- Modo música ---------- */
/** Carrega uma música: tom, escala, andamento, estilo, timbres e acordes. Devolve a configuração anterior (para desfazer). */
