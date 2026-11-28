// Formas de acorde do modo Guitarra/Violão contra as formas que todo violonista conhece.
// Uso: node tests/test_fretboard.mjs
import { chordShape, shapeText, TUNING } from '../public/js/fretboard.js';

const Q = { '': [0, 4, 7, 12], m: [0, 3, 7, 12], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 'm7(b5)': [0, 3, 6, 10], '°7': [0, 3, 6, 9] };
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
// Formas aceitas (qualquer uma da lista conta como certa)
const CLASSIC = [
  ['C', '', 'x32010'], ['G', '', '320003 320033'], ['D', '', 'xx0232'], ['A', '', 'x02220'], ['E', '', '022100'],
  ['F', '', '133211'], ['Bb', '', 'x13331'], ['B', '', 'x24442'], ['Ab', '', '466544'], ['Db', '', 'x46664'], ['Eb', '', 'x68886'], ['Gb', '', '244322'],
  ['A', 'm', 'x02210'], ['E', 'm', '022000'], ['D', 'm', 'xx0231'], ['B', 'm', 'x24432'], ['F#', 'm', '244222'], ['C', 'm', 'x35543'], ['G', 'm', '355333'], ['F', 'm', '133111'], ['Bb', 'm', 'x13321'], ['Eb', 'm', 'x68876'],
  ['G', '7', '320001'], ['C', '7', 'x32310'], ['D', '7', 'xx0212'], ['A', '7', 'x02020'], ['E', '7', '020100'], ['B', '7', 'x21202'], ['Eb', '7', 'x68686'], ['Ab', '7', '464544'],
  ['C', 'maj7', 'x32000'], ['F', 'maj7', 'xx3210'], ['G', 'maj7', '320002'], ['D', 'maj7', 'xx0222'], ['A', 'maj7', 'x02120'], ['Db', 'maj7', 'x46564'], ['Gb', 'maj7', '2x332x'], ['Ab', 'maj7', '4x554x'], ['E', 'maj7', '021100'],
  ['A', 'm7', 'x02010'], ['D', 'm7', 'xx0211'], ['E', 'm7', '020000'], ['B', 'm7', 'x20202'], ['F', 'm7', '131111'], ['Bb', 'm7', 'x13121'], ['Eb', 'm7', 'x68676'], ['C', 'm7', 'x35343'], ['G', 'm7', '353333'], ['F#', 'm7', '242222'],
  ['B', 'm7(b5)', 'x2323x'], ['E', 'm7(b5)', 'x7878x'], ['F#', 'm7(b5)', '2x221x'], ['C', 'm7(b5)', 'x3434x'], ['G', 'm7(b5)', '3x332x'],
  ['G', '°7', '3x232x'], ['C', '°7', 'x3424x'],
];
let fail = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? `  [${detail}]` : '')); if (!ok) fail++; };
for (const [r, q, exp] of CLASSIC) {
  const t = shapeText(chordShape({ rootPc: PC[r], iv: Q[q] }));
  check(`${r}${q}: ${exp.split(' ')[0]}`, exp.split(' ').includes(t), t);
}
// Toda forma, de qualquer acorde e tom, tem que ser tocável e soar o acorde certo
let bad = [];
for (let r = 0; r < 12; r++) for (const [q, iv] of Object.entries(Q)) for (const high of [false, true]) {
  const sh = chordShape({ rootPc: r, iv }, high), on = sh.frets.map((f, s) => [f, s]).filter(([f]) => f >= 0);
  const pcs = new Set(iv.map(i => (r + i) % 12)), played = on.filter(([f]) => f > 0).map(([f]) => f);
  const ok = on.length >= 4 && on.every(([f, s]) => pcs.has((TUNING[s] + f) % 12)) && (TUNING[on[0][1]] + on[0][0]) % 12 === r
    && (!played.length || Math.max(...played) - Math.min(...played) <= 3) && (!high || on[0][0] >= 5);   // aguda: fundamental da casa 5 em diante
  if (!ok) bad.push(`${r}${q}${high ? ' aguda' : ''}: ${shapeText(sh)}`);
}
check('todas as formas: só notas do acorde, fundamental no baixo, no máximo 4 casas de abertura, aguda com a fundamental da casa 5 em diante', !bad.length, bad.slice(0, 4).join('; '));
console.log(`\n${CLASSIC.length + 1 - fail}/${CLASSIC.length + 1} passaram`);
process.exit(fail ? 1 : 0);
