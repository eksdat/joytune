// Interface: barra superior, palco (aviso de início, funções do centro, faixa "Agora"), avisos, abas do celular,
// gravações e calibração. Só lê o estado e chama ações; não guarda estado musical.
import { $, el, fmtTime } from '../util.js';
import { noteName, flatFor, KEY_LABELS, SCALES } from '../theory.js';
import { LEAD, STYLES, STRINGS, PLAY_MODES } from '../sounds.js';
import { GLYPH_TXT, actionText } from '../mapping.js';
import { cfg, replaceCfg } from '../config.js';
import { SONGS } from '../songs.js';
import { say, changed } from '../bus.js';
import { E } from '../audio.js';
import { P, F, TOUCH, actionOfKey, bindKey, bindLabel, cal, calPrompt, CAL_STEPS, skipCalStep, finishCal } from '../input.js';
import { S, R, readout, toggleRhythm, setBpm, tapTempo, setStyle, releaseAll, loadSong, applyEngine, isStrings, stringTimbre, setPlay } from '../music.js';
import { recs, rec, toggleRecord, saveFile, removeRec } from '../recorder.js';
import { SLOTS } from './schematic.js';

export const keyLabel = (key, scale) => `${KEY_LABELS[key].replace(/ \(.*\)/, '')} ${SCALES[scale].label.toLowerCase()}`;

/* ---------- Avisos ---------- */
let toastTimer = 0;
export function notify({ text, label, fn }) {
  const t = $('#toast'), b = $('#toast-act');
  $('#toast-text').textContent = text; t.hidden = false;
  b.hidden = !label; if (label) { b.textContent = label; b.onclick = () => { fn(); t.hidden = true; }; }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, label ? 7000 : 4500);
}

/* ---------- Legendas: o que cada controle faz agora ---------- */
const actOf = k => { const a = actionOfKey(k); return a && actionText(a, isStrings()); };
export function slotLabel(id) {
  const s = SLOTS[id], f = F();
  const shorts = [...new Set(s.keys.map(actOf).map(a => a ? a.short : 'Sem função'))];
  const ctl = { lt: f.names[6], lb: f.names[4], rt: f.names[7], rb: f.names[5], ls: 'Stick E', rs: 'Stick D', dpad: 'D-pad',
    face: f.glyphs.map(g => GLYPH_TXT[g] || g).join(' '), back: f.names[8], guide: f.names[16], start: f.names[9] }[id];
  let sub = '';
  if (s.sub) { const sa = actOf(s.sub); sub = `Clique: ${sa ? sa.short.toLowerCase() : 'sem função'}`; }
  return { ctl, fn: shorts.length === 1 ? shorts[0] : 'Várias', sub };
}
const CENTER = ['back', 'guide', 'start'];
export function renderCenterKeys() {
  const box = $('#center-keys'); box.replaceChildren();
  for (const id of CENTER) { const l = slotLabel(id), it = el('span', 'ck'); it.dataset.slot = id; it.append(el('span', 'ctl', l.ctl), el('span', 'fn', l.fn)); box.append(it); }
}
export function renderLegend(openMap) {
  const box = $('#panel-fn'); box.replaceChildren();
  const list = el('dl', 'legend-list');
  for (const id of ['lt', 'rt', 'lb', 'rb', 'face', 'ls', 'rs', 'dpad', ...CENTER]) {
    const l = slotLabel(id), dd = el('dd', null, l.fn);
    if (l.sub) dd.append(el('span', 'sub', l.sub));
    list.append(el('dt', null, l.ctl), dd);
  }
  const b = el('button', 'btn', 'Trocar funções'); b.type = 'button'; b.onclick = openMap;
  box.append(list, b);
}

/* ---------- Barra superior ---------- */
export function initTopBar({ openSettings, openRecs }) {
  const sel = $('#style'), opt = (v, t) => { const o = el('option', null, t); o.value = v; return o; };
  const gs = el('optgroup'); gs.label = 'Estilos'; gs.append(...Object.entries(STYLES).map(([k, s]) => opt(k, s.label)));
  // Músicas agrupadas por artista; a opção leva só o título para caber no celular
  const groups = new Map();
  for (const [k, s] of Object.entries(SONGS)) { if (!groups.has(s.artist)) { const g = el('optgroup'); g.label = `Músicas: ${s.artist}`; groups.set(s.artist, g); } groups.get(s.artist).append(opt('song:' + k, s.title)); }
  sel.replaceChildren(gs, ...groups.values());
  sel.addEventListener('change', () => {
    if (!sel.value.startsWith('song:')) { setStyle(sel.value); return; }
    const id = sel.value.slice(5), song = SONGS[id], before = loadSong(id); if (!before) return;
    say(`${song.title}: ${keyLabel(song.key, song.scale)}, ${song.bpm} BPM. ${TOUCH.on && !P.id ? 'Os acordes estão no topo da tela.' : 'Os acordes estão no stick esquerdo.'}`, 'Desfazer', () => { replaceCfg(before); R.progPos = -1; applyEngine(); changed('all'); });
  });
  document.querySelectorAll('#play-mode [data-play]').forEach(b => b.addEventListener('click', () => setPlay(b.dataset.play)));
  $('#btn-play').addEventListener('click', async () => { if (!E.ready) await E.init(); toggleRhythm(); });
  $('#btn-rec').addEventListener('click', () => toggleRecord());
  $('#btn-recs').addEventListener('click', openRecs);
  $('#bpm-down').addEventListener('click', () => setBpm(cfg.bpm - 1));
  $('#bpm-up').addEventListener('click', () => setBpm(cfg.bpm + 1));
  $('#tap').addEventListener('click', tapTempo);
  const bpm = $('#bpm');
  const commit = () => { const v = parseInt(bpm.value, 10); if (Number.isFinite(v)) setBpm(v); else bpm.value = cfg.bpm; };
  bpm.addEventListener('change', commit);
  bpm.addEventListener('keydown', e => {
    if (e.key === 'Enter') { commit(); bpm.blur(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { setBpm(cfg.bpm + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); e.preventDefault(); }
    else if (e.key === 'Escape') { bpm.value = cfg.bpm; bpm.blur(); }
  });
  bpm.addEventListener('wheel', e => { if (document.activeElement !== bpm) return; e.preventDefault(); setBpm(cfg.bpm - Math.sign(e.deltaY)); }, { passive: false });
  $('#conn').addEventListener('click', () => openSettings('pad'));
  $('#btn-settings').addEventListener('click', () => openSettings('pad'));
  $('#btn-share').addEventListener('click', () => openSettings('share'));
}
export function renderTransport() {
  const play = $('#btn-play'); play.classList.toggle('on', R.on);
  play.setAttribute('aria-label', R.on ? 'Parar ritmo' : 'Tocar ritmo'); play.title = R.on ? 'Parar ritmo (P)' : 'Tocar ritmo (P)';
  play.querySelector('use').setAttribute('href', R.on ? '#i-stop' : '#i-play');
  const r = $('#btn-rec'); r.classList.toggle('on', !!rec.mr); r.setAttribute('aria-label', rec.mr ? 'Parar gravação' : 'Gravar');
  if (!rec.mr) $('#rec-time').textContent = 'Gravar';
  $('#rec-count').textContent = recs.length ? String(recs.length) : '';
  $('#btn-recs').setAttribute('aria-label', recs.length ? `Gravações (${recs.length})` : 'Gravações');
  if (document.activeElement !== $('#bpm')) $('#bpm').value = cfg.bpm;
  $('#style').value = cfg.song ? 'song:' + cfg.song : cfg.style;
  document.querySelectorAll('#play-mode [data-play]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.play === cfg.play)));
}
export function renderConnection() {
  const on = !!P.id;
  $('#conn-led').classList.toggle('on', on);
  $('#conn-name').textContent = on ? P.name : TOUCH.on ? 'Tela' : S.keyboardMode ? 'Teclado' : 'Nenhum controle';
  $('#conn').title = on ? `${P.name}: abrir ajustes do controle` : 'Conecte um controle e aperte qualquer botão';
}

/* ---------- Aviso de início no palco ---------- */
/* Como conectar, conforme o aparelho */
export const PLATFORM = (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) ? 'ios'
  : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop';
const PAIR = 'Xbox: segure o botão de parear até o logo piscar rápido. PlayStation: segure Share (ou Create) e PS até a luz piscar.';
const CONNECT = {
  ios: `Pareie o controle em Ajustes > Bluetooth. ${PAIR} Depois volte aqui e aperte qualquer botão do controle.`,
  android: `Pareie o controle em Configurações > Bluetooth, ou ligue por cabo USB-C. ${PAIR} Depois volte aqui e aperte qualquer botão do controle.`,
  desktop: 'Ligue por cabo USB ou Bluetooth e aperte qualquer botão. O navegador só mostra o controle depois do primeiro botão apertado.',
};
export function renderGate() {
  const g = $('#gate'), d = $('#diagram');
  let title = '', text = '', start = false, touch = false, note = '';
  if (!E.ready) { title = 'Ative o som para começar'; text = 'O navegador só toca áudio depois de um toque ou clique.'; start = true; }
  else if (!P.id && !S.keyboardMode && !TOUCH.on) {
    title = 'Conecte um controle'; text = CONNECT[PLATFORM]; touch = true;
    note = PLATFORM !== 'desktop' ? 'Sem controle, dá para tocar na própria tela.'
      : isStrings() ? 'Ou toque pelo teclado: Espaço e E na batida, J, K, L e Ç nas cordas.' : 'Ou toque pelo teclado: J, K, L, Ç e Espaço.';
  }
  g.hidden = !title || TOUCH.on; d.classList.toggle('idle', !!title);
  $('#gate-title').textContent = title; $('#gate-text').textContent = text; $('#gate-note').textContent = note;
  $('#btn-start').hidden = !start; $('#btn-touch').hidden = !touch;
}

/* ---------- Por quadro: faixa "Agora", batidas, tempo de gravação ---------- */
const lastTxt = {};
const setTxt = (id, t) => { if (lastTxt[id] !== t) { $(id).textContent = t; lastTxt[id] = t; } };
export function cuesNow() {
  if (S.played || !(P.id || S.keyboardMode || TOUCH.on)) return new Set();
  return new Set(isStrings() ? [bindKey(cfg.map.airLead)] : [bindKey(cfg.map.note1), bindKey(cfg.map.airLead)]);
}
/* Entrada: o último controle acionado e a função dele, a partir do estado real do controle */
const IN = { prev: new Set(), last: '', t: 0 };
const DIRS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const ctlName = k => (TOUCH.on && !P.id) ? 'Tela' : k[0] === 's' ? (k === 's0' ? 'Stick E' : 'Stick D') : F().names[+k.slice(1)];
const fnName = k => { const a = actOf(k); return a ? a.label.replace(/\s*\(.*\)$/, '') : 'Sem função'; };
function updateInput(now, vp) {
  const cur = new Set();
  if (vp) {
    for (let i = 0; i <= 16; i++) if (vp.b[i] > (i === 6 || i === 7 ? .08 : .5)) cur.add('b' + i);
    for (const n of [0, 2]) if (Math.hypot(vp.a[n], vp.a[n + 1]) > .35) cur.add('s' + n);
  }
  for (const k of cur) if (!IN.prev.has(k)) { IN.last = k; }
  IN.prev = cur;
  const held = IN.last && cur.has(IN.last); if (held) IN.t = now;
  if (!IN.last) return;
  setTxt('#in-ctl', ctlName(IN.last)); setTxt('#in-fn', fnName(IN.last));
  let d = '';
  if (held && (IN.last === 'b6' || IN.last === 'b7')) d = `${Math.round(vp.b[+IN.last.slice(1)] * 100)}% de pressão`;
  else if (held && IN.last[0] === 's') { const n = +IN.last.slice(1), ang = Math.atan2(vp.a[n + 1], vp.a[n]); d = `Direção ${DIRS[(Math.round(ang / (Math.PI / 4)) + 8) % 8]}`; }
  else d = held ? 'Apertado' : 'Solto';
  setTxt('#in-detail', d);
  $('#in-ctl').classList.toggle('on', !!held);
  $('.now-in').classList.toggle('stale', !held && now - IN.t > 2500);
}
export function updateNow(now, vp) {
  updateInput(now, vp);
  const flat = flatFor(cfg.key, cfg.scale), strings = isStrings();
  if (strings) {   // Guitarra/Violão: o acorde da última batida e a força dela
    const st = S.strum, fresh = st && now - st.t < 1500;
    setTxt('#cap-note', 'Acorde'); setTxt('#cap-air', 'Força');
    setTxt('#now-note', st ? st.name : '—'); $('#now-note').classList.toggle('dim', !fresh);
    setTxt('#now-inst', `${PLAY_MODES[cfg.play]} ${STRINGS[stringTimbre()].label.toLowerCase()}`);
  } else {
    setTxt('#cap-note', 'Nota'); setTxt('#cap-air', 'Fôlego');
    setTxt('#now-note', S.leadMidi != null ? noteName(S.leadMidi, flat) : '—');
    $('#now-note').classList.toggle('dim', !S.sounding);
    setTxt('#now-inst', LEAD[cfg.inst].label + (cfg.duet !== 'off' ? ' com segunda voz' : ''));
  }
  const air = Math.round(S.air * 100); $('#air-bar').style.width = `${air}%`; setTxt('#air-val', `${air}%`);
  if (!S.played && (P.id || S.keyboardMode || TOUCH.on)) {
    setTxt('#param-label', 'Para começar');
    setTxt('#param-val', strings
      ? (P.id ? `Aperte ${bindLabel(cfg.map.airLead)} para a batida; o stick esquerdo troca o acorde` : TOUCH.on ? 'Passe o dedo pelas cordas' : 'Aperte Espaço para a batida')
      : (P.id ? `Segure ${bindLabel(cfg.map.note1)} e aperte ${bindLabel(cfg.map.airLead)}` : TOUCH.on ? 'Segure uma nota; mais perto do topo, mais forte' : 'Segure J e aperte Espaço'));
    $('#param-val').classList.remove('stale');
  } else {
    setTxt('#param-label', readout.label || 'Último ajuste'); setTxt('#param-val', readout.value || '—');
    $('#param-val').classList.toggle('stale', now - readout.t > 2500);
  }
  let cur = -1;
  if (R.on && E.ready) { const tt = E.now - (E.ctx.outputLatency || 0) - (E.ctx.baseLatency || 0); for (const bt of R.beats) if (tt >= bt.t && tt - bt.t < .1) cur = bt.n; }
  document.querySelectorAll('#beats i').forEach((b, i) => b.classList.toggle('on', i === cur));
  if (rec.mr) setTxt('#rec-time', fmtTime((now - rec.start) / 1000));
}
export function updateCenterKeys(vp) {
  for (const it of document.querySelectorAll('#center-keys .ck')) {
    const s = SLOTS[it.dataset.slot]; it.classList.toggle('on', !!vp && s.keys.some(k => vp.b[+k.slice(1)] > .5));
  }
}

/* ---------- Abas (celular) ---------- */
export function initTabs() {
  const tabs = [...document.querySelectorAll('#tabs [role=tab]')];
  const select = t => { $('#main').dataset.tab = t; tabs.forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t))); };
  tabs.forEach(b => b.addEventListener('click', () => select(b.dataset.tab)));
  $('#tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = tabs.findIndex(b => b.getAttribute('aria-selected') === 'true'), n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    select(n.dataset.tab); n.focus(); e.preventDefault();
  });
}

/* ---------- Diálogos ---------- */
export function initDialogs() {
  document.querySelectorAll('dialog.sheet').forEach(d => {
    d.addEventListener('click', e => { if (e.target === d && d.id !== 'dlg-cal') d.close(); });
    d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
    d.addEventListener('close', () => { S.resync = true; });
  });
  $('#cal-skip').addEventListener('click', skipCalStep);
  $('#cal-cancel').addEventListener('click', () => finishCal(false));
  $('#dlg-cal').addEventListener('cancel', e => { e.preventDefault(); finishCal(false); });
}
export function openDialog(id) { const d = document.getElementById(id); releaseAll(); if (!d.open) d.showModal(); }
export function renderRecs() {
  const list = $('#rec-list'); list.replaceChildren();
  if (!recs.length) { list.append(el('p', 'muted', 'Nenhuma gravação ainda. Use Gravar na barra de cima, a tecla R ou o botão central do controle.')); return; }
  recs.forEach((r, idx) => {
    const item = el('div', 'rec-item'), row = el('div', 'rec-row');
    const dl = el('button', 'btn', 'Baixar'); dl.type = 'button'; dl.onclick = () => saveFile(r.file, r.blob);
    const del = el('button', 'btn', 'Excluir'); del.type = 'button'; del.onclick = () => removeRec(idx);
    row.append(el('span', 'rec-name', r.name), el('span', 'muted num', fmtTime(r.dur)), dl, del);
    const au = el('audio'); au.controls = true; au.src = r.url; au.preload = 'metadata';
    item.append(row, au); list.append(item);
  });
}
export function onCal(kind) {
  const d = $('#dlg-cal');
  if (kind === 'close') { if (d.open) d.close(); return; }
  if (kind === 'open' && !d.open) d.showModal();
  const [k] = CAL_STEPS[cal.step];
  $('#cal-step').textContent = `Passo ${cal.step + 1} de ${CAL_STEPS.length}`;
  $('#cal-big').textContent = calPrompt();
  $('#cal-sub').textContent = cal.phase === 'wait' ? 'Solte todos os botões e sticks.' : 'Aguardando…';
  $('#cal-bar').value = cal.step;
  $('#cal-skip').textContent = k === 'x' ? 'Pular este eixo' : 'Não tenho este botão';
}
