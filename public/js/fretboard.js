// Braço da guitarra e do violão: afinação padrão e formas de acorde tocáveis (onde vão os dedos).
// Só teoria: não toca nada. Uma forma lista a casa de cada corda, da 6ª (Mi grave) à 1ª (Mi agudo); -1 = corda abafada.
// Sem dependências de navegador: roda também no Node (testes de unidade).
const pc12 = n => ((n % 12) + 12) % 12;

export const TUNING = [40, 45, 50, 55, 59, 64]; // Mi2 Lá2 Ré3 Sol3 Si3 Mi4
export const STRING_LABELS = ['6ª', '5ª', '4ª', '3ª', '2ª', '1ª'];

const cache = new Map();
const MUTE = null;
const parse = t => [...t].map(c => (c === 'x' ? -1 : Number(c)));

// Acordes abertos que todo violonista conhece, por qualidade (intervalos) e nota da fundamental.
const OPEN = {
  '0,4,7,12': { 0: 'x32010', 2: 'xx0232', 4: '022100', 7: '320003', 9: 'x02220' },
  '0,3,7,12': { 2: 'xx0231', 4: '022000', 9: 'x02210' },
  '0,4,7,10': { 0: 'x32310', 2: 'xx0212', 4: '020100', 7: '320001', 9: 'x02020', 11: 'x21202' },
  '0,4,7,11': { 0: 'x32000', 2: 'xx0222', 4: '021100', 5: 'xx3210', 7: '320002', 9: 'x02120' },
  '0,3,7,10': { 2: 'xx0211', 4: '020000', 9: 'x02010', 11: 'x20202' },
  '0,7,12,19': { 4: '022xxx', 9: 'x022xx', 2: 'xx023x' },   // power chords: só fundamental, quinta e oitava
};
// Formas móveis (com pestana na casa da fundamental): E = fundamental na 6ª corda, A = na 5ª. Casas relativas; null = abafada.
const MOVABLE = {
  '0,4,7,12': { E: [0, 2, 2, 1, 0, 0], A: [MUTE, 0, 2, 2, 2, 0] },
  '0,3,7,12': { E: [0, 2, 2, 0, 0, 0], A: [MUTE, 0, 2, 2, 1, 0] },
  '0,4,7,10': { E: [0, 2, 0, 1, 0, 0], A: [MUTE, 0, 2, 0, 2, 0] },
  '0,4,7,11': { E: [0, MUTE, 1, 1, 0, MUTE], A: [MUTE, 0, 2, 1, 2, 0] },
  '0,3,7,10': { E: [0, 2, 0, 0, 0, 0], A: [MUTE, 0, 2, 0, 1, 0] },
  '0,3,6,10': { E: [0, MUTE, 0, 0, -1, MUTE], A: [MUTE, 0, 1, 0, 1, MUTE] },
  '0,3,6,9':  { E: [0, MUTE, -1, 0, -1, MUTE], A: [MUTE, 0, 1, -1, 1, MUTE] },
  '0,7,12,19': { E: [0, 2, 2, MUTE, MUTE, MUTE], A: [MUTE, 0, 2, 2, MUTE, MUTE] },
};
const ROOT_STRING = { E: 0, A: 1 };

/**
  Forma de um acorde no braço: { frets, notes, base }.
  frets: casa por corda (-1 abafada, 0 solta); notes: notas MIDI por corda (null se abafada); base: casa onde o desenho começa.
  Normal: acorde aberto quando existe; senão a forma com pestana mais perto da pestana do violão.
  high = true: a forma com pestana entre as casas 5 e 12, como o "oitava acima" do modo melodia.
*/
export function chordShape(ch, high = false) {
  const key = `${ch.rootPc}|${ch.iv.join(',')}|${high ? 1 : 0}`;
  if (!cache.has(key)) cache.set(key, pickShape(ch, high));
  return cache.get(key);
}

function pickShape(ch, high) {
  const q = ch.iv.join(','), root = pc12(ch.rootPc);
  if (!high && OPEN[q] && OPEN[q][root]) return make(parse(OPEN[q][root]));
  const forms = MOVABLE[q];
  if (forms) {
    const cands = [];
    for (const [name, rel] of Object.entries(forms)) {
      for (const at of [pc12(root - TUNING[ROOT_STRING[name]]), pc12(root - TUNING[ROOT_STRING[name]]) + 12]) {
        const frets = rel.map(r => (r === MUTE ? -1 : at + r));
        if (frets.some(f => f < -1 || f > 15) || rel.some((r, s) => r !== MUTE && at + r < 0)) continue;
        cands.push({ frets, at, cost: high ? (at >= 5 && at <= 12 ? Math.abs(at - 7) : 99) : at + (name === 'A' ? .1 : 0) });
      }
    }
    cands.sort((a, b) => a.cost - b.cost);
    if (cands.length && cands[0].cost < 99) return make(cands[0].frets);
  }
  return findShape(ch, high);
}

function make(frets) {
  const played = frets.filter(f => f > 0);
  return { frets, notes: frets.map((f, s) => (f < 0 ? null : TUNING[s] + f)), base: played.length && Math.max(...played) > 4 ? Math.min(...played) : 1 };
}

/** Acordes sem forma pronta (m(maj7), maj7(♯5)…): procura uma forma tocável no braço. */
function findShape(ch, high) {
  const root = pc12(ch.rootPc);
  const pcs = new Set(ch.iv.map(i => pc12(root + i)));
  const third = pc12(root + ch.iv[1]), fifth = pc12(root + ch.iv[2]);
  const seventh = ch.iv[3] % 12 ? pc12(root + ch.iv[3]) : null;
  // Obrigatórias: fundamental, terça e sétima; a quinta só quando é alterada (♭5, ♯5), porque aí ela define o acorde.
  const need = [root, third]; if (seventh != null) need.push(seventh); if (ch.iv[2] !== 7) need.push(fifth);
  let best = null;
  const [lo, hi] = high ? [5, 12] : [1, 9];
  for (let p = lo; p <= hi; p++) {
    const open = !high && p <= 1;   // corda solta só junto de casas baixas (1 a 4)
    const opts = TUNING.map(t => {
      const o = [-1];
      if (open && pcs.has(pc12(t))) o.push(0);
      for (let f = p; f <= p + 3; f++) if (pcs.has(pc12(t + f))) o.push(f);
      return o;
    });
    const frets = new Array(6);
    const walk = s => {
      if (s === 6) { const sc = score(frets, root, third, fifth, need, high); if (sc != null && (!best || sc < best.sc)) best = { sc, frets: frets.slice() }; return; }
      for (const f of opts[s]) { frets[s] = f; walk(s + 1); }
    };
    walk(0);
  }
  return best ? make(best.frets) : fallback(ch);
}

/** Nota de pontuação de uma forma (menor = melhor) ou null se não dá para tocar. */
function score(frets, root, third, fifth, need, high) {
  const on = []; for (let s = 0; s < 6; s++) if (frets[s] >= 0) on.push(s);
  if (on.length < 4) return null;
  const bass = on[0];
  if (pc12(TUNING[bass] + frets[bass]) !== root) return null;            // fundamental no baixo
  const first = on[0], last = on[on.length - 1];
  let inner = 0; for (let s = first; s <= last; s++) if (frets[s] < 0) inner++;
  if (inner > 1) return null;
  const tones = on.map(s => pc12(TUNING[s] + frets[s]));
  for (const n of need) if (!tones.includes(n)) return null;
  const fretted = on.filter(s => frets[s] > 0).map(s => frets[s]);
  const minF = fretted.length ? Math.min(...fretted) : 0, maxF = fretted.length ? Math.max(...fretted) : 0, span = maxF - minF;
  if (span > 3) return null;
  // Dedos: notas presas, contando como um dedo só a pestana (mesma casa mais baixa em várias cordas, sem corda solta no meio)
  let fingers = fretted.length, barre = false;
  const atMin = on.filter(s => frets[s] === minF && minF > 0);
  if (atMin.length >= 2) {
    const a = atMin[0];
    if (on.filter(s => s >= a).every(s => frets[s] >= minF)) { fingers -= atMin.length - 1; barre = true; }
  }
  if (fingers > 4) return null;
  const top = 5 - last;                                                   // cordas agudas abafadas
  let sc = (high ? Math.abs(minF - 7) * .6 : minF) - 1.6 * on.length + 3 * inner + .8 * top + .6 * span + (span === 3 ? 2.5 : 0) + (barre ? .5 : 0) + .7 * bass + .5 * fingers;
  if (!tones.includes(fifth)) sc += .8;
  if (tones.filter(t => t === third).length > 1) sc += .4;
  return sc;
}

/** Sem forma tocável (acorde raro): empilha as notas do acorde a partir da fundamental mais grave possível. */
function fallback(ch) {
  const root = pc12(ch.rootPc), base = 40 + pc12(root - 40);
  const notes = [null, null, ...ch.iv.map(i => base + 12 + i)].slice(0, 6);
  return { frets: notes.map(n => (n == null ? -1 : 0)), notes, base: 1 };
}

/** Texto curto da forma, como nas revistas de cifra: x32010. Casas acima de 9 vão entre parênteses. */
export const shapeText = sh => sh.frets.map(f => (f < 0 ? 'x' : f > 9 ? `(${f})` : String(f))).join('');

/* ---------- Capotraste e afinações ---------- */
export const TUNINGS = { standard: 'Padrão (Mi Lá Ré Sol Si Mi)', half: 'Meio tom abaixo', dropd: 'Drop D (6ª corda em Ré)' };
/**
  Forma como ela é tocada no instrumento, com capotraste e afinação: { frets, notes, base, capo }.
  O acorde que soa é sempre o mesmo; muda a forma da mão. Com capo na casa 2, um Ré sai com a forma de Dó
  duas casas acima (cordas soltas brilhando). Meio tom abaixo: as cordas soam meio tom mais grave, então a forma
  é a do acorde meio tom acima. Drop D: a 6ª corda vira Ré e dá um baixo grave aos acordes que cabem nela;
  o power chord vira um dedo só, três cordas na mesma casa.
*/
export function playShape(ch, high = false, capo = 0, tuning = 'standard') {
  const h = tuning === 'half' ? 1 : 0;
  const rel = chordShape({ rootPc: pc12(ch.rootPc - capo + h), iv: ch.iv }, high);
  let frets = rel.frets.map(f => (f < 0 ? -1 : f + capo));
  let notes = rel.notes.map(n => (n == null ? null : n + capo - h));
  if (tuning === 'dropd') {
    const low = 38, root = pc12(ch.rootPc);
    let f = pc12(root - low); if (f < capo) f += 12;
    if (ch.iv[1] === 7) { frets = [f, f, f, -1, -1, -1]; notes = [low + f, 45 + f, 50 + f, null, null, null]; }
    else if (frets[0] >= 0) { frets[0] += 2; notes[0] = low + frets[0]; }   // a forma já usava a 6ª: mesma nota, duas casas acima
    else {   // 6ª abafada: entra o Ré grave (ou a fundamental) só se cair perto da mão
      const pl = frets.filter(x => x > capo), lo = pl.length ? Math.min(...pl) : capo, hi = pl.length ? Math.max(...pl) : capo;
      if (f === capo || (f >= lo - 1 && f <= Math.max(hi, lo + 3))) { frets[0] = f; notes[0] = low + f; }
    }
  }
  const pl = frets.filter(x => x > 0);
  return { frets, notes, base: pl.length && Math.max(...pl) > 4 ? Math.min(...pl) : 1, capo };
}
