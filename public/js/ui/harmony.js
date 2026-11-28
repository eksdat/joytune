// Painel de harmonia: acorde atual, notas dos botões, anel de acordes do stick e progressão da Jam.
import { $, el, sv } from '../util.js';
import { KEY_LABELS, SCALES, ARROWS, CHORD_SETS, noteName, pcName, flatFor } from '../theory.js';
import { pc12 } from '../util.js';
import { cfg, save } from '../config.js';
import { S, R, setChordSlot, leadMidi, harmonyChanged, setDuet, toggleJam, chordAt, progSlots, ringSlots, setChordSet, isStrings, currentShape, fingerString } from '../music.js';
import { STRING_LABELS, shapeText } from '../fretboard.js';
import { bindLabel } from '../input.js';
import { changed } from '../bus.js';

const KEY_SHORT = KEY_LABELS.map(l => l.replace(/ \(.*\)/, ''));
const ringPos = i => { const a = (i * 45 - 90) * Math.PI / 180; return [150 + 104 * Math.cos(a), 100 + 70 * Math.sin(a)]; };
let ringBtns = [], last = {};

export function initHarmony() {
  const key = $('#key'), scale = $('#scale');
  key.replaceChildren(...KEY_SHORT.map((l, i) => { const o = el('option', null, l); o.value = i; return o; }));
  scale.replaceChildren(...Object.entries(SCALES).map(([k, s]) => { const o = el('option', null, s.label); o.value = k; return o; }));
  key.addEventListener('change', () => { cfg.key = Number(key.value); harmonyChanged(); });
  scale.addEventListener('change', () => { cfg.scale = scale.value; harmonyChanged(); });
  $('#mode-chord').addEventListener('click', () => { cfg.mode = 'chord'; save(); renderHarmony(); });
  $('#mode-scale').addEventListener('click', () => { cfg.mode = 'scale'; save(); renderHarmony(); });
  $('#duet').addEventListener('change', e => setDuet(e.target.value));
  $('#ext').addEventListener('change', e => { cfg.ext = e.target.checked; harmonyChanged(); });
  $('#comp').addEventListener('change', e => { cfg.comp = e.target.checked; save(); });
  $('#quant').addEventListener('change', e => { cfg.quant = e.target.checked; save(); });
  $('#auto-strum').addEventListener('change', e => { cfg.autoStrum = e.target.checked; save(); changed('harmony'); });
  $('#jam').addEventListener('change', e => { if (cfg.jam !== e.target.checked) toggleJam(); });
  const sets = $('#chords'); for (const [k, label] of Object.entries(CHORD_SETS)) { const o = el('option', null, label); o.value = k; sets.append(o); }
  sets.addEventListener('change', () => setChordSet(sets.value));
  const ring = $('#ring');
  ringBtns = [0, 1, 2, 3, 4, 5, 6, 7].map(i => {
    const [x, y] = ringPos(i), b = el('button', 'rc'); b.type = 'button';
    b.style.left = `${x / 3}%`; b.style.top = `${y / 2}%`;
    b.append(el('span', 'rc-name'), el('span', 'rc-deg'));
    b.addEventListener('click', () => setChordSlot(i, false));
    ring.append(b); return b;
  });
  const btns = $('#btn-notes');
  for (let k = 0; k < 4; k++) { const c = el('div', 'bn'); c.append(el('span', 'bn-btn'), el('span', 'bn-note')); btns.append(c); }
}

/** Quando tom, escala, estilo ou opções mudam. */
export function renderHarmony() {
  $('#key').value = String(cfg.key); $('#scale').value = cfg.scale;
  $('#mode-chord').setAttribute('aria-pressed', String(cfg.mode === 'chord'));
  $('#mode-scale').setAttribute('aria-pressed', String(cfg.mode === 'scale'));
  $('#duet').value = cfg.duet; $('#ext').checked = cfg.ext; $('#comp').checked = cfg.comp; $('#jam').checked = cfg.jam;
  $('#quant').checked = cfg.quant; $('#auto-strum').checked = cfg.autoStrum;
  $('#chords').value = cfg.chords;
  const slots = ringSlots();
  ringBtns.forEach((b, i) => {
    // As diagonais ficam mais apagadas: os quatro acordes principais (↑ → ↓ ←) saltam aos olhos
    const ch = chordAt(i); b.classList.toggle('extra', i % 2 === 1);
    b.children[0].textContent = ch.name; b.children[1].textContent = `${ARROWS[i]} ${ch.roman}`;
    b.setAttribute('aria-label', `${ch.name}, stick para ${ARROWS[i]}, tecla ${slots.indexOf(i) + 1}`);
  });
  const prog = $('#prog'); prog.replaceChildren();
  for (const slot of progSlots()) {
    const ch = chordAt(slot), li = el('li'); li.append(el('span', 'p-name', ch.name), el('span', 'p-deg', ch.roman)); prog.append(li);
  }
  // Guitarra/Violão: a forma no braço aparece; as opções que só valem para a melodia somem
  const strings = isStrings();
  $('#shape').hidden = !strings; $('#opt-mode').hidden = strings; $('#opt-duet').hidden = strings; $('#opt-auto').hidden = !strings;
  $('#cap-btns').textContent = strings ? 'Cordas nos botões' : 'Notas nos botões';
  document.querySelectorAll('#btn-notes .bn-btn').forEach((e, k) => { e.textContent = bindLabel(cfg.map['note' + (k + 1)]); });
  last = {};
}

/** Por quadro: só escreve no DOM quando algo muda. */
export function updateHarmony() {
  const flat = flatFor(cfg.key, cfg.scale), ch = S.chord;
  const sig = `${ch.name}|${cfg.ext}|${flat}`;
  if (last.chord !== sig) {
    $('#chord').textContent = ch.name; $('#degree').textContent = `grau ${ch.roman}`;
    const pcs = [...new Set(ch.iv.map(i => pc12(ch.rootPc + i)))]; if (cfg.ext) pcs.push(pc12(ch.rootPc + 2));
    const tones = pcs.map(pc => pcName(pc, flat));
    const t = $('#tones'); t.replaceChildren(...tones.map(n => el('span', null, n))); last.chord = sig;
  }
  if (isStrings()) updateStrings(flat);
  else {
    const notes = [0, 1, 2, 3].map(k => leadMidi(k, S.reg)), ns = notes.join(',') + '|' + (S.sounding ? S.noteIdx : -1);
    if (last.notes !== ns) {
      document.querySelectorAll('#btn-notes .bn').forEach((c, k) => { c.children[1].textContent = noteName(notes[k], flat); c.title = ''; c.classList.toggle('on', S.sounding && S.noteIdx === k); });
      last.notes = ns;
    }
  }
  const nx = S.pending != null ? S.pending : R.on && cfg.jam ? R.nextSlot() : -1, rs = `${S.chordSlot}|${nx}`;   // próximo: o da Jam ou o que espera o tempo
  if (last.ring !== rs) { ringBtns.forEach((b, i) => { b.classList.toggle('on', i === S.chordSlot); b.classList.toggle('next', i === nx && i !== S.chordSlot); }); last.ring = rs; }
  const [x, y] = S.chordAxes, dx = 150 + x * 22, dy = 100 + y * 22, ds = `${dx.toFixed(1)},${dy.toFixed(1)}`;
  if (last.dot !== ds) { const d = $('#ring-dot'), v = $('#ring-vec'); d.setAttribute('cx', dx); d.setAttribute('cy', dy); v.setAttribute('x2', dx); v.setAttribute('y2', dy); v.classList.toggle('on', Math.hypot(x, y) > .15); last.dot = ds; }
  const pp = R.on && cfg.jam ? R.progPos : -1, ps = `${pp}|${cfg.jam}`;
  if (last.prog !== ps) { const items = $('#prog').children; for (let i = 0; i < items.length; i++) items[i].classList.toggle('on', i === pp); $('#prog').classList.toggle('off', !cfg.jam); last.prog = ps; }
}

/* ---------- Guitarra e violão: forma no braço e cordas nos botões ---------- */
function updateStrings(flat) {
  const sh = currentShape(), st = S.strum, lit = st && st.dir === 'pick' && performance.now() - st.t < 350 ? st.s : -1;
  const strs = [0, 1, 2, 3].map(fingerString), ns = `${shapeText(sh)}|${strs.join(',')}|${lit}|${flat}`;
  if (last.notes !== ns) {
    document.querySelectorAll('#btn-notes .bn').forEach((c, k) => {
      const s = strs[k]; c.children[1].textContent = noteName(sh.notes[s], flat);
      c.title = `${STRING_LABELS[s]} corda`; c.classList.toggle('on', s === lit);
    });
    last.notes = ns;
  }
  const sig = `${shapeText(sh)}|${S.chord.name}|${flat}|${S.reg}|${cfg.gtr.capo}|${cfg.gtr.tuning}`;
  if (last.shape === sig) return; last.shape = sig;
  drawShape($('#shape-svg'), sh, flat);
  $('#shape-text').textContent = shapeText(sh);
  const g = cfg.gtr, tun = g.tuning === 'half' ? 'Meio tom abaixo. ' : g.tuning === 'dropd' ? 'Drop D. ' : '';
  $('#shape-sub').textContent = `${g.capo ? `Capo na casa ${g.capo}. ` : ''}${tun}${sh.base > 1 ? `A partir da casa ${sh.base}. ` : ''}${S.reg ? 'Forma aguda.' : `${bindLabel(cfg.map.register)} segura a forma aguda.`}`;
  $('#shape-svg').setAttribute('aria-label', `${S.chord.name}: ${shapeText(sh)}`);
}
/** Diagrama de acorde: cordas na vertical (6ª à esquerda), casas na horizontal, pestana quando há. */
function drawShape(svg, sh, flat) {
  svg.replaceChildren();
  const X = s => 16 + s * 20, Y = f => 24 + f * 20, base = sh.base, rows = 5;
  if (base === 1) sv('rect', { class: 'sh-nut', x: X(0) - 1, y: Y(0) - 3, width: X(5) - X(0) + 2, height: 4, rx: 1 }, svg);
  else sv('text', { class: 'sh-base', x: 2, y: Y(0.5) + 4 }, svg).textContent = String(base);
  for (let f = 0; f <= rows; f++) sv('line', { class: 'sh-fret', x1: X(0), x2: X(5), y1: Y(f), y2: Y(f) }, svg);
  for (let s = 0; s < 6; s++) sv('line', { class: 'sh-str', x1: X(s), x2: X(s), y1: Y(0), y2: Y(rows) }, svg);
  const fretted = sh.frets.map((f, s) => [f, s]).filter(([f]) => f > 0), minF = Math.min(...fretted.map(([f]) => f));
  const atMin = fretted.filter(([f]) => f === minF).map(([, s]) => s);
  if (atMin.length >= 2 && sh.frets.slice(atMin[0]).every(f => f >= minF)) {   // pestana: uma barra só
    const r = minF - base + .5; sv('rect', { class: 'sh-barre', x: X(atMin[0]) - 7, y: Y(r) - 7, width: X(5) - X(atMin[0]) + 14, height: 14, rx: 7 }, svg);
  }
  sh.frets.forEach((f, s) => {
    if (f < 0) sv('text', { class: 'sh-x', x: X(s), y: Y(0) - 8 }, svg).textContent = '×';
    else if (f === 0) sv('circle', { class: 'sh-open', cx: X(s), cy: Y(0) - 12, r: 4.5 }, svg);
    else sv('circle', { class: 'sh-dot', cx: X(s), cy: Y(f - base + .5), r: 7 }, svg);
    if (sh.notes[s] != null) sv('text', { class: 'sh-note', x: X(s), y: Y(rows) + 13 }, svg).textContent = pcName(sh.notes[s], flat);
  });
}
