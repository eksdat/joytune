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
export const ROMAN = ['I','II','III','IV','V','VI','VII'];
export const RING = [0, 4, 1, 5, 2, 6, 3, 'b']; // direções do stick: ↑ ↗ → ↘ ↓ ↙ ← ↖
export const ARROWS = ['↑','↗','→','↘','↓','↙','←','↖'];
export const QUALITY = { '0,4,7,11':'maj7', '0,4,7,10':'7', '0,3,7,10':'m7', '0,3,6,10':'m7(♭5)', '0,3,6,9':'°7', '0,3,7,11':'m(maj7)', '0,4,8,11':'maj7(♯5)' };
export function buildChord(slot, key, scaleId) {
  const s = SCALES[scaleId].steps;
  let rootRel, iv, roman;
  if (slot === 'b') { const mn = s[2] === 3; rootRel = mn ? s[4] : 10; iv = [0,4,7,10]; roman = mn ? 'V7' : '♭VII7'; }
  else {
    const tones = [0,2,4,6].map(o => { const i = slot + o; return s[i % 7] + 12 * Math.floor(i / 7); });
    rootRel = tones[0]; iv = tones.map(t => t - rootRel);
    const q = QUALITY[iv.join(',')] || '';
    roman = (iv[1] === 3 ? ROMAN[slot].toLowerCase() : ROMAN[slot]) + (q === 'm7(♭5)' ? 'ø' : q === '°7' ? '°' : '');
  }
  const rootPc = (key + rootRel) % 12;
  return { rootPc, iv, roman, name: pcName(rootPc, flatFor(key, scaleId)) + (QUALITY[iv.join(',')] || '') };
}
/* Condução de vozes: escolhe a inversão mais próxima do acorde anterior. Com 9ª: voicing sem fundamental (3, 5, 7, 9). */
export function voiceChord(ch, prev, ext) {
  let pcs = ch.iv.map(i => pc12(ch.rootPc + i));
  if (ext) pcs = [pcs[1], pcs[2], pcs[3], pc12(ch.rootPc + 2)];
  let best = null, bestCost = Infinity;
  for (let r = 0; r < 4; r++) {
    const order = pcs.slice(r).concat(pcs.slice(0, r));
    for (let low = 50; low <= 62; low++) {
      if (pc12(low) !== order[0]) continue;
      const v = [low]; for (let k = 1; k < 4; k++) { let n = v[k - 1] + 1; while (pc12(n) !== order[k]) n++; v.push(n); }
      if (v[3] > 74) continue;
      const cost = prev ? v.reduce((acc, n, k) => acc + Math.abs(n - prev[k]), 0) : Math.abs(v[0] - 55) + Math.abs(v[3] - 67);
      if (cost < bestCost) { bestCost = cost; best = v; }
    }
  }
  return best || [55, 59, 62, 65];
}
