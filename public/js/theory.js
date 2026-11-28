// Teoria musical: escalas, acordes e condução de vozes. Funções puras.
import { pc12 } from './util.js';

export const SHARP = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const FLAT  = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
export const FLAT_KEYS = new Set([1, 3, 5, 8, 10]);
export const KEY_LABELS = ['Dó (C)','Ré♭ (D♭)','Ré (D)','Mi♭ (E♭)','Mi (E)','Fá (F)','Fá♯ (F♯)','Sol (G)','Lá♭ (A♭)','Lá (A)','Si♭ (B♭)','Si (B)'];
export const SCALES = {
  major: { label: 'Maior', steps: [0,2,4,5,7,9,11] }, minor: { label: 'Menor natural', steps: [0,2,3,5,7,8,10] },
  dorian: { label: 'Dórico', steps: [0,2,3,5,7,9,10] }, mixolydian: { label: 'Mixolídio', steps: [0,2,4,5,7,9,10] },
  harmonic: { label: 'Menor harmônico', steps: [0,2,3,5,7,8,11] },
};
export const PARENT = { major: 0, minor: 3, dorian: -2, mixolydian: -7, harmonic: 3 };
export const flatFor = (key, sc) => FLAT_KEYS.has(pc12(key + (PARENT[sc] || 0)));
export const pcName = (pc, flat) => (flat ? FLAT : SHARP)[pc12(pc)];
export const noteName = (m, flat) => pcName(m, flat) + (Math.floor(m / 12) - 1);
export const ARROWS = ['↑','↗','→','↘','↓','↙','←','↖'];

/*
  Acordes do stick. Cada direção tem uma função fixa, igual nos três conjuntos, para a mão aprender uma vez só.
  Girando no sentido horário pelas direções principais (↑ → ↓ ←) sai a progressão mais tocada do pop:
  I V vi IV nas escalas maiores e i ♭VI ♭III ♭VII nas menores. As diagonais trazem os vizinhos mais usados.
  Nada de acorde diminuto: é o que mais soa "errado" para quem não estuda harmonia.
*/
const DEG = { '1': 0, 'b2': 1, '2': 2, 'b3': 3, '3': 4, '4': 5, 'b5': 6, '5': 7, 'b6': 8, '6': 9, 'b7': 10, '7': 11 };
const RN = { '1': 'I', 'b2': '♭II', '2': 'II', 'b3': '♭III', '3': 'III', '4': 'IV', 'b5': '♭V', '5': 'V', 'b6': '♭VI', '6': 'VI', 'b7': '♭VII', '7': 'VII' };
//            ↑            ↗            →            ↘            ↓             ↙             ←             ↖
const LAYOUT = {
  major: [['1', 'M'], ['3', 'm'], ['5', 'M'], ['2', 'm'], ['6', 'm'], ['b7', 'M'], ['4', 'M'], ['4', 'm']],
  minor: [['1', 'm'], ['4', 'm'], ['b6', 'M'], ['5', 'M'], ['b3', 'M'], ['5', 'm'], ['b7', 'M'], ['4', 'M']],
};
// Com sétima: a mesma função, com a sétima que soa natural nela (dominante no V, no ♭VII e no IV do menor).
const SEVENTH = {
  major: ['maj7', 'm7', '7', 'm7', 'm7', '7', 'maj7', 'm7'],
  minor: ['m7', 'm7', 'maj7', '7', 'maj7', 'm7', '7', '7'],
};
// Power chords (fundamental e quinta, sem terça): as fundamentais que o rock usa, sem repetir nenhuma.
const POWER = { major: ['1', '3', '5', '2', '6', 'b7', '4', 'b6'], minor: ['1', '4', 'b6', '5', 'b3', '2', 'b7', 'b2'] };
const Q = {
  M: { iv: [0, 4, 7, 12], suffix: '' }, m: { iv: [0, 3, 7, 12], suffix: 'm' },
  maj7: { iv: [0, 4, 7, 11], suffix: 'maj7' }, m7: { iv: [0, 3, 7, 10], suffix: 'm7' }, '7': { iv: [0, 4, 7, 10], suffix: '7' },
  '5': { iv: [0, 7, 12, 19], suffix: '5' },
};
export const CHORD_SETS = { simple: 'Simples', seventh: 'Com sétima', power: 'Power chords' };
/** Escalas com terça menor usam o desenho menor do stick. */
export const familyOf = scaleId => (SCALES[scaleId].steps[2] === 3 ? 'minor' : 'major');

/** Acorde de uma direção do stick (0 = ↑, no sentido horário) no tom, escala e conjunto escolhidos. */
export function chordFor(slot, key, scaleId, set = 'simple') {
  const fam = familyOf(scaleId), [deg0, tri] = LAYOUT[fam][slot];
  const deg = set === 'power' ? POWER[fam][slot] : deg0;
  let qid = set === 'power' ? '5' : set === 'seventh' ? SEVENTH[fam][slot] : tri;
  if (qid === 'maj7' && slot === 0 && scaleId === 'mixolydian') qid = '7';   // no mixolídio o I tem sétima menor
  const q = Q[qid];
  const minorish = qid === 'm' || qid === 'm7';
  const rootPc = pc12(key + DEG[deg]);
  // Graus emprestados (♭VII, ♭VI…) se escrevem com bemol; os outros seguem a grafia do tom
  const flat = deg.startsWith('b') || flatFor(key, scaleId);
  const roman = (minorish ? RN[deg].toLowerCase() : RN[deg]) + (qid === '7' ? '7' : '');
  return { rootPc, iv: q.iv.slice(), roman, name: pcName(rootPc, flat) + q.suffix, deg, q: qid };
}
/*
  Condução de vozes: quatro vozes na inversão mais próxima do acorde anterior. Tríades dobram uma nota
  (a de baixo, uma oitava acima) em vez de pular de oitava. Com 9ª: sem fundamental (3, 5, 7 ou oitava, 9).
*/
export function voiceChord(ch, prev, ext) {
  let pcs = ch.iv.map(i => pc12(ch.rootPc + i));
  if (ext) pcs = [pcs[1], pcs[2], pcs[3], pc12(ch.rootPc + 2)];
  const U = [...new Set(pcs)];
  let best = null, bestCost = Infinity;
  for (let r = 0; r < U.length; r++) {
    const order = U.slice(r).concat(U.slice(0, r));
    for (let low = 50; low <= 62; low++) {
      if (pc12(low) !== order[0]) continue;
      const v = [low]; for (let k = 1; k < order.length; k++) { let n = v[k - 1] + 1; while (pc12(n) !== order[k]) n++; v.push(n); }
      while (v.length < 4) v.push(v[v.length - U.length] + 12);
      if (v[3] > 76) continue;
      const cost = prev ? v.reduce((acc, n, k) => acc + Math.abs(n - prev[k]), 0) : Math.abs(v[0] - 55) + Math.abs(v[3] - 67);
      if (cost < bestCost) { bestCost = cost; best = v; }
    }
  }
  return best || [55, 59, 62, 65];
}
