// Entrada: controle (Gamepad API) e teclado.
// Lê o hardware, normaliza qualquer controle para um controle virtual padrão (17 botões, 4 eixos),
// calibra controles fora do padrão e aprende novos botões. Não toca som e não desenha nada.
import { clamp, lerp, store } from './util.js';
import { cfg, save } from './config.js';
import { ACTIONS, ACT, FAMILIES } from './mapping.js';
import { say, emit, changed } from './bus.js';

export const P = { index: null, id: '', name: '', vendor: 'xbox', standard: true, lastPoll: 0, pollDt: 4, error: null, seen: false };
export const CAL = store.get('joytune.calib', {}) || {};
/** Ganchos preenchidos pela camada musical: soltar tudo e ignorar a próxima borda de botão. */
export const hooks = { release() {}, resync() {} };

export const family = () => cfg.family !== 'auto' ? cfg.family : P.vendor;
export const F = () => FAMILIES[family()];
export const NM = i => F().names[i];

function vendorOf(id) {
  const s = id.toLowerCase();
  if (/054c|dualsense|dualshock|playstation|wireless controller|ps4|ps5/.test(s)) return 'ps';
  if (/057e|pro controller|joy-con|nintendo|switch/.test(s)) return 'nin';
  return 'xbox';
}
const prettyName = id => id.replace(/\(.*?\)/g, ' ').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').replace(/\s+/g, ' ').trim() || 'Controle';

/** Controle ativo: o que recebeu entrada mais recente. */
export function getPad() {
  let pads;
  try { pads = navigator.getGamepads ? navigator.getGamepads() : []; }
  catch (e) { if (!P.error) { P.error = e.name || 'erro'; say('A leitura do controle está bloqueada nesta janela. Abra o JoyTune numa aba própria.'); } return null; }
  P.error = null;
  let best = null;
  for (const p of pads) if (p && p.connected && (!best || p.timestamp > best.timestamp)) best = p;
  if (!best) { P.index = null; return null; }
  const cur = P.index != null ? pads[P.index] : null;
  if (cur && cur.connected && cur.id === P.id && best.timestamp - cur.timestamp < 1000) return cur;
  Object.assign(P, { index: best.index, id: best.id, name: prettyName(best.id), vendor: vendorOf(best.id), standard: best.mapping === 'standard' }); resetTrig();
  emit('pad', true);
  return best;
}
/** Chamado quando o controle some. */
/** Controle virtual da tela de toque: mesmo formato do controle normalizado (17 botões, 4 eixos). */
export const TOUCH = { on: false, b: new Array(17).fill(0), a: [0, 0, 0, 0] };
/** Junta o controle físico com o da tela: botão vale o maior dos dois; eixo da tela vence quando está em uso. */
export function mergeTouch(vp) {
  if (!TOUCH.on) return vp;
  if (!vp) return { b: TOUCH.b.slice(), a: TOUCH.a.slice() };
  return { b: vp.b.map((v, i) => Math.max(v, TOUCH.b[i])), a: vp.a.map((v, i) => (TOUCH.a[i] !== 0 ? TOUCH.a[i] : v)) };
}
export function padLost() { Object.assign(P, { seen: false, id: '', name: '', index: null }); emit('pad', false); }

// Gatilhos analógicos: vale o valor. `pressed` só conta quando o botão não informa valor (alguns controles digitais).
export const rawB = (gp, i) => { const b = gp.buttons[i]; if (!b) return 0; return typeof b === 'object' ? (b.value > 0 ? b.value : b.pressed ? 1 : 0) : b; };
function srcVal(gp, s) {
  if (!s) return 0;
  if (s.t === 'b') return rawB(gp, s.i);
  const v = gp.axes[s.i]; if (v == null) return 0;
  if (s.t === 'h') return Math.abs(v - s.v) < .12 ? 1 : 0;
  if (s.t === 'a') return s.rest === -1 ? clamp((v + 1) / 2, 0, 1) : clamp((v - (s.rest || 0)) * s.sign, 0, 1);
  return 0;
}
/** Controle físico → controle virtual padrão. Daqui para frente ninguém sabe qual controle é. */
export function normalize(gp) {
  const c = CAL[gp.id], b = new Array(17).fill(0), a = [0, 0, 0, 0];
  if (c) { for (let i = 0; i < 17; i++) b[i] = srcVal(gp, c.b[i]); for (let i = 0; i < 4; i++) { const s = c.a[i]; a[i] = s ? clamp((gp.axes[s.i] ?? 0) * s.sign, -1, 1) : 0; } }
  else { for (let i = 0; i < 17; i++) b[i] = rawB(gp, i); for (let i = 0; i < 4; i++) a[i] = gp.axes[i] ?? 0; }
  return { b, a };
}
export const bVal = (vp, bd) => (vp && bd && bd.t === 'b') ? vp.b[bd.i] : 0;
export const bDown = (vp, bd) => bVal(vp, bd) > .5;
export const bStick = (vp, bd) => (vp && bd && bd.t === 's') ? [vp.a[bd.x], vp.a[bd.y]] : [0, 0];
/* ---------- Gatilhos ---------- */
/** O que se sabe dos gatilhos do controle atual: analógico se aparecer qualquer valor intermediário; digital se só der 0 e 1. */
export const TRIG = { analog: false, digital: false, fulls: 0, wasFull: [false, false], raw: [0, 0] };
export function resetTrig() { Object.assign(TRIG, { analog: false, digital: false, fulls: 0, wasFull: [false, false], raw: [0, 0] }); }
/** Chamado a cada leitura com o controle físico já normalizado (sem a tela de toque). */
export function observeTriggers(vp) {
  if (!vp) { TRIG.raw = [0, 0]; return; }
  [6, 7].forEach((i, n) => {
    const v = vp.b[i]; TRIG.raw[n] = v;
    if (v > .04 && v < .96) { TRIG.analog = true; TRIG.digital = false; }
    if (v >= .999 && !TRIG.wasFull[n]) { TRIG.wasFull[n] = true; TRIG.fulls++; }
    if (v < .5) TRIG.wasFull[n] = false;
  });
  if (!TRIG.analog && TRIG.fulls >= 2) TRIG.digital = true;
}
/** Expoente da curva: sensibilidade baixa pede mais pressão; alta reage a toque leve. 50 = 1,35 (o padrão de antes). */
export const trigGamma = sens => sens <= 50 ? lerp(2.4, 1.35, sens / 50) : lerp(1.35, .55, (sens - 50) / 50);
/** Pressão do gatilho (0 a 1) para fôlego (0 a 1), com zona morta, ponto de força máxima e curva ajustáveis. */
export function trigCurve(v) {
  const t = cfg.trig;
  if (TRIG.digital && v >= .999) return t.digital / 100;
  const dz = t.dz / 100, mx = Math.max(dz + .05, t.max / 100);
  return Math.pow(clamp((v - dz) / (mx - dz), 0, 1), trigGamma(t.sens));
}
export function deadzone([x, y], dz) { const m = Math.hypot(x, y); if (m < dz) return [0, 0]; const k = Math.min(1, (m - dz) / (1 - dz)) / m; return [x * k, y * k]; }

/* ---------- Teclado ---------- */
export const KB = new Set(), KB_HIT = new Set();
export const KB_MAP = { note1: 'KeyJ', note2: 'KeyK', note3: 'KeyL', note4: 'Semicolon', register: 'KeyI', kick: 'KeyS', snare: 'KeyA', hatC: 'KeyD', hatO: 'KeyW', drumBank: 'KeyQ', rhythm: 'KeyP', mode: 'KeyM', record: 'KeyR', jam: 'KeyG', fall: 'KeyF' };
export const KB_PLAY_KEYS = new Set([...Object.values(KB_MAP), 'Space', 'KeyE']);
export const kbDown = id => KB_MAP[id] ? (KB.has(KB_MAP[id]) || KB_HIT.has(KB_MAP[id])) : false;
export const kbAnalog = id => id === 'airLead' ? (KB.has('Space') ? .8 : 0) : id === 'airSection' ? (KB.has('KeyE') ? .7 : 0) : 0;
export const kbExpr = () => [(KB.has('ArrowRight') ? 1 : 0) - (KB.has('ArrowLeft') ? 1 : 0), (KB.has('ArrowDown') ? 1 : 0) - (KB.has('ArrowUp') ? 1 : 0)];

/* ---------- Calibração ---------- */
export const CAL_STEPS = [['b',0],['b',1],['b',2],['b',3],['b',4],['b',5],['t',6],['t',7],['b',8],['b',9],['b',10],['b',11],['b',12],['b',13],['b',14],['b',15],['b',16],['x',0],['x',1],['x',2],['x',3]];
const AXIS_PROMPTS = ['Empurre o stick esquerdo para a direita', 'Empurre o stick esquerdo para baixo', 'Empurre o stick direito para a direita', 'Empurre o stick direito para baixo'];
export const cal = { active: false, step: 0, phase: 'wait', rest: null, res: null, padId: '' };
export function calPrompt() {
  const [k, i] = CAL_STEPS[cal.step];
  if (k === 'x') return AXIS_PROMPTS[i];
  const extra = { 6: ' (gatilho esquerdo)', 7: ' (gatilho direito)', 10: ' (clique no stick esquerdo)', 11: ' (clique no stick direito)', 12: ' (D-pad para cima)', 13: ' (D-pad para baixo)', 14: ' (D-pad para a esquerda)', 15: ' (D-pad para a direita)', 16: ' (botão central)' }[i] || '';
  return 'Aperte ' + NM(i) + extra;
}
const rawSnap = gp => ({ b: gp.buttons.map((_, i) => rawB(gp, i)), a: [...gp.axes] });
export function startCal() {
  const gp = getPad(); if (!gp) { say('Conecte o controle e aperte um botão antes de calibrar.'); return; }
  hooks.release();
  Object.assign(cal, { active: true, step: 0, phase: 'wait', padId: gp.id, rest: rawSnap(gp), res: { b: new Array(17).fill(null), a: new Array(4).fill(null) } });
  emit('cal', 'open');
}
export function finishCal(ok) {
  cal.active = false; hooks.resync(); emit('cal', 'close');
  if (ok) { CAL[cal.padId] = cal.res; store.set('joytune.calib', CAL); say('Controle calibrado.'); changed('all'); }
}
export function skipCalStep() { cal.step++; cal.phase = 'wait'; if (cal.step >= CAL_STEPS.length) finishCal(true); else emit('cal', 'step'); }
const used = s => [...cal.res.b, ...cal.res.a].some(u => u && u.t === s.t && u.i === s.i && (s.t !== 'h' || Math.abs(u.v - s.v) < .05) && (s.t !== 'a' || u.sign === s.sign));
export function calStep(gp) {
  if (!gp || gp.id !== cal.padId) return;
  const r = cal.rest, n = rawSnap(gp);
  const neutral = n.b.every((v, i) => v < .3 || (r.b[i] ?? 0) > .3) && n.a.every((v, i) => Math.abs(v - (r.a[i] ?? 0)) < .35);
  if (cal.phase === 'wait') { if (neutral) { cal.phase = 'listen'; emit('cal', 'step'); } return; }
  const [k, i] = CAL_STEPS[cal.step]; let found = null;
  if (k === 'x') {
    n.a.forEach((v, j) => { const d = v - (r.a[j] ?? 0); if (!found && Math.abs(d) > .6 && Math.abs(r.a[j] ?? 0) < .5 && !cal.res.a.some(u => u && u.i === j)) found = { i: j, sign: Math.sign(d) }; });
    if (found) cal.res.a[i] = found;
  } else {
    n.b.forEach((v, j) => { if (!found && v > (k === 't' ? .4 : .5) && (r.b[j] ?? 0) < .3) { const s = { t: 'b', i: j }; if (!used(s)) found = s; } });
    if (!found) n.a.forEach((v, j) => {
      const rest = r.a[j] ?? 0, d = v - rest; if (found || Math.abs(d) < .5) return;
      let s;
      if (k === 't') s = rest < -.5 ? { t: 'a', i: j, rest: -1, sign: 1 } : { t: 'a', i: j, rest: 0, sign: Math.sign(d) };
      else if (Math.abs(rest) > 1.05 || (Math.abs(v) > .05 && Math.abs(Math.abs(v) - 1) > .1)) s = { t: 'h', i: j, v };
      else s = { t: 'a', i: j, rest: 0, sign: Math.sign(d) };
      if (!used(s)) found = s;
    });
    if (found) cal.res.b[i] = found;
  }
  if (found) { cal.step++; cal.phase = 'wait'; if (cal.step >= CAL_STEPS.length) finishCal(true); else emit('cal', 'step'); }
}

/* ---------- Trocar a função de um botão ---------- */
export const learn = { active: false, action: null, base: null, t0: 0 };
export function startLearn(id) {
  const gp = getPad(); if (!gp) { say('Conecte o controle e aperte um botão primeiro.'); return; }
  hooks.release(); const vp = normalize(gp);
  Object.assign(learn, { active: true, action: id, t0: performance.now(), base: { b: [...vp.b], a: [...vp.a] } });
  changed('map');
  say(ACT[id].kind === 'stick' ? 'Empurre o stick que quer usar para a direita.' : 'Aperte o botão que quer usar.');
}
export function cancelLearn(msg) { learn.active = false; learn.action = null; hooks.resync(); changed('map'); if (msg) say(msg); }
export function learnStep(vp) {
  if (!vp) return;
  if (performance.now() - learn.t0 > 10000) { cancelLearn('Nada foi detectado. Tente de novo.'); return; }
  const A = ACT[learn.action], base = learn.base; let found = null;
  if (A.kind === 'btn') vp.b.forEach((v, i) => { if (!found && v > .5 && base.b[i] < .5) found = { t: 'b', i }; });
  else if (A.kind === 'analog') vp.b.forEach((v, i) => { if (!found && v - base.b[i] > .4) found = { t: 'b', i }; });
  else vp.a.forEach((v, i) => { if (!found && Math.abs(v - base.a[i]) > .6) { const x = i - (i % 2); found = { t: 's', x, y: x + 1 }; } });
  if (found) { const id = learn.action; learn.active = false; learn.action = null; hooks.resync(); assign(id, found); }
}
export const bindKey = b => !b ? '' : b.t === 's' ? `s${b.x}` : `b${b.i}`;
export const actionOfKey = k => ACTIONS.find(a => bindKey(cfg.map[a.id]) === k) || null;
/** Liga uma ação a um botão. Se o botão já tinha dono, as duas ações trocam de lugar. */
export function assign(id, b) {
  const old = cfg.map[id], key = bindKey(b); let swapped = null;
  for (const a of ACTIONS) if (a.id !== id && bindKey(cfg.map[a.id]) === key) { cfg.map[a.id] = (!old || ((a.kind === 'stick') === (old.t === 's'))) ? old : null; swapped = a; }
  cfg.map[id] = b; save(); changed('all');
  say(swapped ? `${ACT[id].label} agora em ${bindLabel(b)}. ${swapped.label} foi para ${bindLabel(cfg.map[swapped.id])}.` : `${ACT[id].label} agora em ${bindLabel(b)}.`);
}
export function bindLabel(b) { if (!b) return '—'; if (b.t === 'b') return NM(b.i) ?? `Botão ${b.i}`; return b.x === 0 ? 'Stick esquerdo' : 'Stick direito'; }
