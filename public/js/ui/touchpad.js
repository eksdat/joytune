// Controle na tela: para tocar sem controle, no celular, tablet ou com o mouse.
// Não toca som direto: escreve num controle virtual (TOUCH) que passa pelo mesmo caminho do controle físico
// (mapeamento → estado musical → áudio). Por isso fôlego, legato, queda de nota e gravação funcionam igual.
// Exceção: as seis cordas da Guitarra e do Violão, que não existem num controle; elas chamam a camada musical direto.
import { $, el, clamp, store } from '../util.js';
import { cfg } from '../config.js';
import { TOUCH } from '../input.js';
import { S, setChordSlot, chordAt, ringSlots, leadMidi, activeSong, isStrings, currentShape, pluckString } from '../music.js';
import { STRING_LABELS } from '../fretboard.js';
import { noteName, flatFor } from '../theory.js';
import { changed } from '../bus.js';

const NOTE_IDS = ['note1', 'note2', 'note3', 'note4'];
const DRUMS = [['kick', 'Bumbo'], ['snare', 'Caixa'], ['hatC', 'Chimbal'], ['hatO', 'Aberto']];
const btnOf = id => { const b = cfg.map[id]; return b && b.t === 'b' ? b.i : -1; };
const axisOf = id => { const b = cfg.map[id]; return b && b.t === 's' ? b.x : -1; };
const press = (id, v) => { const i = btnOf(id); if (i >= 0) TOUCH.b[i] = v; };

const held = new Map();          // pointerId → { k, x0, pad }
let last = null;                 // dedo mais recente nas notas: ele controla fôlego e curva
let chordBtns = [], notePads = [], strLines = [], lastSig = '';
const swipes = new Map();      // pointerId → { y, t } nas cordas

export function setTouchMode(on) {
  TOUCH.on = on; store.set('joytune.touch', on); releaseTouch();
  $('#main').classList.toggle('touch-on', on); $('#touch').hidden = !on;
  $('#mode-pad').setAttribute('aria-pressed', String(!on)); $('#mode-touch').setAttribute('aria-pressed', String(on));
  S.resync = true; changed('pad-mode');
}
export function releaseTouch() {
  held.clear(); swipes.clear(); last = null; TOUCH.b.fill(0); TOUCH.a.fill(0);
  notePads.forEach(p => { p.classList.remove('on'); p.style.setProperty('--air', '0%'); });
}

/** Fôlego pela altura do dedo dentro do botão (embaixo: suave; em cima: forte) e curva pelo arraste lateral. */
function express(e, h) {
  const r = h.pad.getBoundingClientRect();
  const air = clamp((r.bottom - e.clientY) / r.height, 0, 1);
  const i = btnOf('airLead'); if (i >= 0) TOUCH.b[i] = air;
  const ax = axisOf('exprStick'); if (ax >= 0) TOUCH.a[ax] = clamp((e.clientX - h.x0) / (r.width * .5), -1, 1);
  h.pad.style.setProperty('--air', `${Math.round(air * 100)}%`);
}
function noteDown(e, k, pad) {
  e.preventDefault(); pad.setPointerCapture(e.pointerId);
  const h = { k, x0: e.clientX, pad }; held.set(e.pointerId, h); last = h;
  press(NOTE_IDS[k], 1); pad.classList.add('on'); express(e, h);
}
function noteMove(e) { const h = held.get(e.pointerId); if (h && h === last) express(e, h); }
function noteUp(e) {
  const h = held.get(e.pointerId); if (!h) return; held.delete(e.pointerId);
  if (![...held.values()].some(o => o.k === h.k)) { press(NOTE_IDS[h.k], 0); h.pad.classList.remove('on'); h.pad.style.setProperty('--air', '0%'); }
  if (h === last) last = [...held.values()].pop() || null;
  if (!held.size) { const i = btnOf('airLead'); if (i >= 0) TOUCH.b[i] = 0; const ax = axisOf('exprStick'); if (ax >= 0) TOUCH.a[ax] = 0; }
}
/** Botão momentâneo (bateria, oitava): fica apertado pelo menos 40 ms para a leitura do controle não perder um toque rápido. */
function momentary(btn, id) {
  let t0 = 0;
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); t0 = performance.now(); press(id, 1); btn.classList.add('on'); });
  const up = () => { const wait = Math.max(0, 40 - (performance.now() - t0)); setTimeout(() => { press(id, 0); btn.classList.remove('on'); }, wait); };
  btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
}

/* Cordas na tela: cada corda que o dedo cruza soa; mais rápido, mais forte. Tocar numa corda soa só ela. */
function stringAt(box, y) { const r = box.getBoundingClientRect(); return clamp(Math.floor((y - r.top) / r.height * 6), 0, 5); }
function lineY(box, s) { const r = box.getBoundingClientRect(); return r.top + (s + .5) * r.height / 6; }
function hitString(s, vel) {
  if (!pluckString(s, vel)) return;
  const l = strLines[s]; l.classList.remove('hit'); void l.offsetWidth; l.classList.add('hit');
}
function strDown(e, box) {
  e.preventDefault(); box.setPointerCapture(e.pointerId);
  swipes.set(e.pointerId, { y: e.clientY, t: performance.now() });
  hitString(stringAt(box, e.clientY), .7);
}
function strMove(e, box) {
  const w = swipes.get(e.pointerId); if (!w) return;
  const y = e.clientY, t = performance.now(), lo = Math.min(w.y, y), hi = Math.max(w.y, y);
  const speed = Math.abs(y - w.y) / Math.max(t - w.t, 1), vel = clamp(.35 + speed * .5, .35, 1);
  const crossed = [0, 1, 2, 3, 4, 5].filter(s => { const ly = lineY(box, s); return ly > lo && ly <= hi; });
  (y > w.y ? crossed : crossed.reverse()).forEach(s => hitString(s, vel));
  w.y = y; w.t = t;
}
const strUp = e => swipes.delete(e.pointerId);

export function initTouch() {
  const strs = $('#tp-strings');
  strLines = [0, 1, 2, 3, 4, 5].map(s => { const l = el('div', 'tp-str'); l.append(el('span', 'tp-str-n', STRING_LABELS[s]), el('i'), el('b', 'tp-str-note')); strs.append(l); return l; });
  strs.addEventListener('pointerdown', e => strDown(e, strs));
  strs.addEventListener('pointermove', e => strMove(e, strs));
  strs.addEventListener('pointerup', strUp); strs.addEventListener('pointercancel', strUp);
  const notes = $('#tp-notes');
  notePads = [0, 1, 2, 3].map(k => {
    const pad = el('button', 'tp-note'); pad.type = 'button';
    pad.append(el('b', 'tp-name'), el('span', 'tp-sub', `Nota ${k + 1}`));
    pad.addEventListener('pointerdown', e => noteDown(e, k, pad));
    pad.addEventListener('pointermove', noteMove);
    pad.addEventListener('pointerup', noteUp); pad.addEventListener('pointercancel', noteUp);
    notes.append(pad); return pad;
  });
  const drums = $('#tp-drums');
  for (const [id, label] of DRUMS) { const b = el('button', 'tp-drum', label); b.type = 'button'; momentary(b, id); drums.append(b); }
  momentary($('#tp-oct'), 'register');
  $('.stage-mode').hidden = false;
  $('#mode-pad').addEventListener('click', () => setTouchMode(false));
  $('#mode-touch').addEventListener('click', () => setTouchMode(true));
  $('#btn-touch').addEventListener('click', () => setTouchMode(true));
  // Menu de contexto e seleção atrapalham segurar o dedo num botão
  $('#touch').addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('blur', releaseTouch);
  if (store.get('joytune.touch', false)) setTouchMode(true);
}

/** Acordes do anel (ou da música) como botões grandes. */
export function renderTouch() {
  // Na tela, os acordes vão em ordem de grau (I, ii, iii…); na música, na ordem da música
  const song = activeSong(), box = $('#tp-chords'), slots = song ? ringSlots() : [0, 2, 4, 6, 1, 3, 5, 7];
  chordBtns = slots.map(slot => {
    const ch = chordAt(slot), b = el('button', 'tp-chord'); b.type = 'button'; b.dataset.slot = slot;
    if (song && slot % 2) b.classList.add('extra');
    b.append(el('b', null, ch.name), el('small', null, ch.roman));
    b.addEventListener('click', () => setChordSlot(slot, false));
    return b;
  });
  box.replaceChildren(...chordBtns); box.dataset.n = String(slots.length);
  const strings = isStrings();   // Guitarra/Violão: as notas viram as seis cordas
  $('#tp-notes').hidden = strings; $('#tp-strings').hidden = !strings;
  $('#tp-oct').textContent = strings ? 'Forma aguda' : 'Oitava acima';
  lastSig = '';
}

/** Por quadro: nomes das notas e acorde ativo. */
export function updateTouch() {
  if (!TOUCH.on) return;
  if (isStrings()) {
    const sh = currentShape(), flat = flatFor(cfg.key, cfg.scale), sig = 'g' + sh.notes.join(',') + '|' + S.chordSlot + flat;
    if (sig === lastSig) return; lastSig = sig;
    strLines.forEach((l, s) => { const m = sh.notes[s]; l.classList.toggle('off', m == null); l.lastChild.textContent = m == null ? '×' : noteName(m, flat); });
    $('#tp-strings').setAttribute('aria-label', `Cordas de ${S.chord.name}: passe o dedo para tocar`);
    chordBtns.forEach(b => b.classList.toggle('on', Number(b.dataset.slot) === S.chordSlot));
    return;
  }
  const flat = flatFor(cfg.key, cfg.scale), names = [0, 1, 2, 3].map(k => noteName(leadMidi(k, S.reg), flat));
  const sig = names.join(',') + '|' + S.chordSlot;
  if (sig === lastSig) return; lastSig = sig;
  notePads.forEach((p, k) => { p.children[0].textContent = names[k]; p.setAttribute('aria-label', `Nota ${k + 1}, ${names[k]}. Segure para tocar; mais perto do topo, mais forte.`); });
  chordBtns.forEach(b => b.classList.toggle('on', Number(b.dataset.slot) === S.chordSlot));
}
