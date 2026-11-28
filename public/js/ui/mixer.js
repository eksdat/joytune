// Mixer: um console com quatro canais, retornos de efeito e saída. Fader, medidor, mudo e envios por canal.
import { $, el } from '../util.js';
import { LEAD, HARM, BASS, KITS, STRINGS, PLAY_MODES } from '../sounds.js';
import { cfg, save } from '../config.js';
import { E, faderGain, toDb } from '../audio.js';
import { setVoice, param, isStrings, stringTimbre, loopRecord, loopUndo, loopClear } from '../music.js';
import { knob } from './knob.js';

// O canal do solo é o instrumento de quem toca: na Guitarra e no Violão, ele mostra os timbres das cordas.
const stringOpts = () => Object.fromEntries(Object.entries(STRINGS).filter(([, t]) => t.play === cfg.play));
const CH = [
  { id: 'lead', name: () => (isStrings() ? PLAY_MODES[cfg.play] : 'Solo'), opts: () => (isStrings() ? stringOpts() : LEAD), val: () => (isStrings() ? stringTimbre() : cfg.inst) },
  { id: 'harm', name: () => 'Harmonia', opts: () => HARM, val: () => cfg.harm },
  { id: 'bass', name: () => 'Baixo', opts: () => BASS, val: () => cfg.bass },
  { id: 'drums', name: () => 'Bateria', opts: () => KITS, val: () => cfg.kit },
];
const meters = {};
let loopSig = '';   // último estado do looper desenhado
const db = v => `${toDb(faderGain(v)).replace('-', '−').replace('.', ',')} dB`;
const apply = () => { save(); E.applyMix(); };

function fader(label, value, onInput) {
  const f = el('input', 'fader'); Object.assign(f, { type: 'range', min: 0, max: 100, step: 1, value });
  f.setAttribute('aria-label', label); f.style.setProperty('--p', `${value}%`);
  f.addEventListener('input', () => { f.style.setProperty('--p', `${f.value}%`); onInput(Number(f.value)); });
  f.addEventListener('dblclick', () => { f.value = 75; f.style.setProperty('--p', '75%'); onInput(75); });
  return f;
}
function meter(id) { const m = el('span', 'lvl'), cover = el('i'); m.append(cover); m.setAttribute('aria-hidden', 'true'); meters[id] = cover; return m; }

export function renderMixer() {
  const root = $('#panel-mix'); root.replaceChildren(); loopSig = '';
  for (const c of CH) {
    const d = { ...c, name: c.name(), opts: c.opts() };
    const m = cfg.mix[d.id], strip = el('div', 'ch'); strip.dataset.ch = d.id;
    const top = el('div', 'ch-top'), name = el('h3', 'ch-name', d.name);
    const mute = el('button', 'mute', 'M'); mute.type = 'button'; mute.title = `Silenciar ${d.name}`; mute.setAttribute('aria-label', `Silenciar ${d.name}`); mute.setAttribute('aria-pressed', String(m.m));
    mute.onclick = () => { m.m = !m.m; mute.setAttribute('aria-pressed', String(m.m)); strip.classList.toggle('muted', m.m); apply(); param(d.name, m.m ? 'silenciado' : 'som ligado'); };
    top.append(name, mute);
    const sel = el('select', 'pop'); sel.setAttribute('aria-label', `Timbre de ${d.name}`);
    sel.replaceChildren(...Object.entries(d.opts).map(([k, o]) => { const op = el('option', null, o.label); op.value = k; return op; })); sel.value = d.val();
    sel.onchange = () => setVoice(d.id, sel.value);
    const out = el('output', 'db num', db(m.v));
    const row = el('div', 'fader-row'); row.append(fader(`Volume de ${d.name}`, m.v, v => { m.v = v; out.textContent = db(v); apply(); param(`Volume de ${d.name}`, db(v)); }), out);
    const sends = el('div', 'sends');
    sends.append(
      knob({ label: 'Rev', title: `Reverb em ${d.name}`, value: m.rev, def: m.rev, onInput: v => { m.rev = v; apply(); param(`Reverb em ${d.name}`, `${v}%`); } }),
      knob({ label: 'Eco', title: `Eco em ${d.name}`, value: m.dly, def: 0, onInput: v => { m.dly = v; apply(); param(`Eco em ${d.name}`, `${v}%`); } }));
    strip.classList.toggle('muted', m.m);
    strip.append(top, sel, row, meter(d.id), sends);
    root.append(strip);
  }
  { // looper: camadas do que você toca, no tempo do ritmo
    const m = cfg.mix.loop, strip = el('div', 'ch loop'); strip.dataset.ch = 'loop';
    const top = el('div', 'ch-top'), name = el('h3', 'ch-name', 'Looper');
    const mute = el('button', 'mute', 'M'); mute.type = 'button'; mute.title = 'Silenciar o looper'; mute.setAttribute('aria-label', 'Silenciar o looper'); mute.setAttribute('aria-pressed', String(m.m));
    mute.onclick = () => { m.m = !m.m; mute.setAttribute('aria-pressed', String(m.m)); strip.classList.toggle('muted', m.m); apply(); param('Looper', m.m ? 'silenciado' : 'som ligado'); };
    top.append(name, mute);
    const btns = el('div', 'loop-btns');
    const recB = el('button', 'btn loop-rec', 'Gravar'); recB.type = 'button'; recB.id = 'loop-rec'; recB.title = 'Grava o que você toca a partir do próximo compasso (O)'; recB.onclick = () => loopRecord();
    const undoB = el('button', 'btn', 'Desfazer'); undoB.type = 'button'; undoB.id = 'loop-undo'; undoB.onclick = () => loopUndo();
    const clrB = el('button', 'btn', 'Limpar'); clrB.type = 'button'; clrB.id = 'loop-clear'; clrB.onclick = () => loopClear();
    btns.append(recB, undoB, clrB);
    const bars = el('select', 'pop'); bars.id = 'loop-bars'; bars.setAttribute('aria-label', 'Tamanho do loop');
    for (const n of [1, 2, 4]) { const o = el('option', null, n === 1 ? '1 compasso' : `${n} compassos`); o.value = String(n); bars.append(o); }
    bars.value = String(cfg.loopBars); bars.onchange = () => { cfg.loopBars = Number(bars.value); save(); };
    const info = el('span', 'loop-info', 'Vazio'); info.id = 'loop-info';
    const pos = el('span', 'loop-pos'); pos.append(el('i')); pos.id = 'loop-pos';
    const out = el('output', 'db num', db(m.v));
    const row = el('div', 'fader-row'); row.append(fader('Volume do looper', m.v, v => { m.v = v; out.textContent = db(v); apply(); param('Volume do looper', db(v)); }), out);
    strip.classList.toggle('muted', m.m);
    strip.append(top, btns, bars, row, meter('loop'), info, pos);
    root.append(strip);
  }
  { // retornos de efeito
    const strip = el('div', 'ch fx'), fx = cfg.mix.fx;
    strip.append(el('h3', 'ch-name', 'Efeitos'), el('p', 'ch-note', 'Volume de retorno'));
    const k = el('div', 'sends big');
    k.append(
      knob({ label: 'Reverb', title: 'Retorno do reverb', value: fx.rev, def: 70, onInput: v => { fx.rev = v; apply(); param('Retorno do reverb', `${v}%`); } }),
      knob({ label: 'Eco', title: 'Retorno do eco', value: fx.dly, def: 50, onInput: v => { fx.dly = v; apply(); param('Retorno do eco', `${v}%`); } }));
    strip.append(k); root.append(strip);
  }
  { // saída
    const m = cfg.mix.master, strip = el('div', 'ch out');
    const out = el('output', 'db num', db(m.v));
    const top = el('div', 'ch-top'); top.append(el('h3', 'ch-name', 'Saída'));
    const row = el('div', 'fader-row'); row.append(fader('Volume geral', m.v, v => { m.v = v; out.textContent = db(v); apply(); param('Volume geral', db(v)); }), out);
    strip.append(top, el('p', 'ch-note', 'Com limitador'), row, meter('master'));
    root.append(strip);
  }
}

const pctOf = p => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(p, 1e-5)) + 48) / 48)) * 100;
const lastW = {};
/** Por quadro: medidores (só quando o mixer está visível). */
export function updateMixer() {
  if (!E.ready || !$('#panel-mix').offsetParent) return;
  updateLooper();
  for (const [id, c] of Object.entries(E.ch)) setMeter(id, c.level());
  setMeter('master', E.levelMaster()); setMeter('loop', E.levelLoop());
}
function setMeter(id, peak) {
  const cover = meters[id]; if (!cover) return;
  const w = Math.round(100 - pctOf(peak));
  if (lastW[id] !== w) { cover.style.width = `${w}%`; lastW[id] = w; }
}

/** Quando um timbre muda fora do mixer (ex.: botão de instrumento no controle). */
export function syncMixer() {
  for (const d of CH) { const s = document.querySelector(`#panel-mix .ch[data-ch="${d.id}"] select`); if (s && s.value !== d.val()) s.value = d.val(); }
}

/* Looper: estado (vazio, esperando o compasso, gravando, camadas) e posição no ciclo. */
function updateLooper() {
  const st = E.loopState || {}, info = $('#loop-info'); if (!info) return;
  const sig = `${st.layers}|${st.recording}|${st.armed}|${st.paused}|${!!E.looper}`;
  if (sig !== loopSig) {
    loopSig = sig;
    info.textContent = !E.looper ? 'Indisponível neste navegador' : st.armed ? 'Grava no próximo compasso…' : st.recording ? 'Gravando…'
      : st.layers ? `${st.layers} ${st.layers === 1 ? 'camada' : 'camadas'}${st.paused ? ', parado com o ritmo' : ''}` : 'Vazio: grava o que você toca';
    const rec = $('#loop-rec'); rec.textContent = st.recording ? 'Cancelar' : st.layers ? 'Nova camada' : 'Gravar'; rec.classList.toggle('on', !!st.recording);
    $('#loop-undo').disabled = !st.layers && !st.recording; $('#loop-clear').disabled = !st.layers && !st.recording; $('#loop-bars').disabled = !!st.layers;
  }
  const bar = $('#loop-pos i'), p = st.len && !st.paused && E.now * E.ctx.sampleRate >= st.origin ? ((E.now * E.ctx.sampleRate - st.origin) % st.len) / st.len : 0;
  bar.style.width = `${Math.round(p * 1000) / 10}%`;
}
