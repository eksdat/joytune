// Configuração: valores padrão, validação de tudo que vem de fora e persistência.
import { clamp, store } from './util.js';
import { SCALES, CHORD_SETS } from './theory.js';
import { LEAD, HARM, BASS, KITS, STYLES, STRINGS, PLAY_MODES } from './sounds.js';
import { ACTIONS, DEFAULT_MAP, FAMILIES } from './mapping.js';

export const DEFAULT_MIX = { lead: { v: 78, m: false, rev: 30, dly: 18 }, harm: { v: 60, m: false, rev: 40, dly: 0 }, bass: { v: 70, m: false, rev: 6, dly: 0 }, drums: { v: 72, m: false, rev: 12, dly: 0 }, fx: { rev: 70, dly: 50 }, loop: { v: 78, m: false }, master: { v: 82 } };
/** Gatilhos: sensibilidade 0–100 (50 = padrão), zona morta e ponto de força máxima em % do curso; fôlego fixo para gatilho digital. */
export const DEFAULT_TRIG = { sens: 50, dz: 3, max: 100, digital: 85 };
/** Guitarra e violão: amplificador (ganho 0–100; graves, médios e agudos em dB), pedais (0–100), capotraste, afinação e velocidade da batida. */
export const DEFAULT_GTR = { gain: 50, bass: 0, mid: 0, treble: 0, chorus: 0, trem: 0, capo: 0, tuning: 'standard', strum: 50 };
// Começa em Dó maior, acordes simples e ritmo Pop: o que soa bem para qualquer pessoa logo no primeiro toque.
export const DEFAULT_CFG = { v: 5, inst: 'sax', harm: 'epiano', bass: 'electric', kit: 'acoustic', mode: 'chord', key: 0, scale: 'major', chords: 'simple', style: 'pop', bpm: 100, swing: .5,
  jam: true, comp: true, ext: false, quant: true, autoStrum: true, metro: false, countIn: true, loopBars: 2, duet: 'off', play: 'melody', guitar: 'clean', acoustic: 'nylon', room: 50, delayT: .75, family: 'auto', trig: DEFAULT_TRIG, gtr: DEFAULT_GTR, mix: DEFAULT_MIX, map: DEFAULT_MAP };
export const clone = o => JSON.parse(JSON.stringify(o));
export function validBinding(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.t === 'b' && Number.isInteger(b.i) && b.i >= 0 && b.i < 17) return { t: 'b', i: b.i };
  if (b.t === 's' && (b.x === 0 || b.x === 2) && b.y === b.x + 1) return { t: 's', x: b.x, y: b.y };
  return null;
}
export function sanitize(o) {
  const c = clone(DEFAULT_CFG);
  if (!o || typeof o !== 'object') return c;
  const pick = (k, ok) => { if (k in o && ok(o[k])) c[k] = o[k]; };
  pick('inst', v => !!LEAD[v]); pick('harm', v => !!HARM[v]); pick('bass', v => !!BASS[v]); pick('kit', v => !!KITS[v]);
  pick('mode', v => v === 'chord' || v === 'scale'); pick('duet', v => ['off','third','sixth','octave'].includes(v)); pick('family', v => v === 'auto' || !!FAMILIES[v]);
  // Tom, escala e estilo de antes da 5.3 (Ré dórico com acordes de sétima) dão lugar aos novos padrões; o resto fica.
  if (o.v >= 5) {
    pick('key', v => Number.isInteger(v) && v >= 0 && v < 12); pick('scale', v => !!SCALES[v]); pick('style', v => !!STYLES[v]);
    pick('chords', v => Object.hasOwn(CHORD_SETS, v));
  }
  pick('play', v => Object.hasOwn(PLAY_MODES, v));
  pick('guitar', v => Object.hasOwn(STRINGS, v) && STRINGS[v].play === 'guitar');
  pick('acoustic', v => Object.hasOwn(STRINGS, v) && STRINGS[v].play === 'acoustic');
  for (const k of ['jam', 'comp', 'ext', 'quant', 'autoStrum', 'metro', 'countIn']) pick(k, v => typeof v === 'boolean');
  pick('loopBars', v => [1, 2, 4].includes(v));
  if (o.v >= 5 && Number.isFinite(o.bpm)) c.bpm = clamp(Math.round(o.bpm), 60, 180);
  if (o.v >= 5 && Number.isFinite(o.swing)) c.swing = clamp(o.swing, .5, .75);
  if (Number.isFinite(o.room)) c.room = clamp(Math.round(o.room), 0, 100);
  if ([.25, .5, .75, 1].includes(o.delayT)) c.delayT = o.delayT;
  if (o.trig && typeof o.trig === 'object') {
    const R = { sens: [0, 100], dz: [0, 25], max: [50, 100], digital: [30, 100] };
    for (const [k, [lo, hi]] of Object.entries(R)) if (Number.isFinite(o.trig[k])) c.trig[k] = clamp(Math.round(o.trig[k]), lo, hi);
  }
  if (o.gtr && typeof o.gtr === 'object') {
    const R = { gain: [0, 100], bass: [-12, 12], mid: [-12, 12], treble: [-12, 12], chorus: [0, 100], trem: [0, 100], capo: [0, 7], strum: [0, 100] };
    for (const [k, [lo, hi]] of Object.entries(R)) if (Number.isFinite(o.gtr[k])) c.gtr[k] = clamp(Math.round(o.gtr[k]), lo, hi);
    if (['standard', 'half', 'dropd'].includes(o.gtr.tuning)) c.gtr.tuning = o.gtr.tuning;
  }
  if (o.mix && typeof o.mix === 'object') {
    for (const ch of ['lead', 'harm', 'bass', 'drums']) {
      const m = o.mix[ch]; if (!m) continue;
      for (const k of ['v', 'rev', 'dly']) if (Number.isFinite(m[k])) c.mix[ch][k] = clamp(Math.round(m[k]), 0, 100);
      if (typeof m.m === 'boolean') c.mix[ch].m = m.m;
    }
    if (o.mix.fx) for (const k of ['rev', 'dly']) if (Number.isFinite(o.mix.fx[k])) c.mix.fx[k] = clamp(Math.round(o.mix.fx[k]), 0, 100);
    if (o.mix.master && Number.isFinite(o.mix.master.v)) c.mix.master.v = clamp(Math.round(o.mix.master.v), 0, 100);
    if (o.mix.loop && Number.isFinite(o.mix.loop.v)) c.mix.loop.v = clamp(Math.round(o.mix.loop.v), 0, 100);
    if (o.mix.loop && typeof o.mix.loop.m === 'boolean') c.mix.loop.m = o.mix.loop.m;
  }
  if (o.map && typeof o.map === 'object' && o.v >= 2) {
    for (const a of ACTIONS) {
      if (!(a.id in o.map)) continue;
      const b = o.map[a.id] === null ? null : validBinding(o.map[a.id]);
      if (b === null || (a.kind === 'stick') === (b.t === 's')) c.map[a.id] = b;
    }
  }
  return c;
}
export const cfg = sanitize(store.get('joytune.v4', null) || store.get('joytune.v3', null));
/** Troca a configuração inteira sem trocar o objeto (quem importou `cfg` continua vendo a atual). */
export function replaceCfg(next) { for (const k of Object.keys(cfg)) delete cfg[k]; Object.assign(cfg, clone(next)); save(); }
let saveTimer = 0;
export const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.set('joytune.v4', cfg), 250); };
export const b64url = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64url = str => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)); return Uint8Array.from(s, ch => ch.charCodeAt(0)); };
export async function encodePreset(c) {
  const out = clone(c);
  const json = JSON.stringify(out);
  if ('CompressionStream' in window) {
    try { const st = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw')); return 'z' + b64url(new Uint8Array(await new Response(st).arrayBuffer())); }
    catch (e) { /* cai para texto */ }
  }
  return 'j' + b64url(new TextEncoder().encode(json));
}
export async function decodePreset(code) {
  const kind = code[0], bytes = unb64url(code.slice(1));
  if (kind === 'z') return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
  if (kind === 'j') return JSON.parse(new TextDecoder().decode(bytes));
  throw new Error('formato');
}
export function extractCode(text) { const t = (text || '').trim(); const m = t.match(/[#&?]p=([A-Za-z0-9_-]+)/); if (m) return m[1]; return /^[zj][A-Za-z0-9_-]+$/.test(t) ? t : null; }
