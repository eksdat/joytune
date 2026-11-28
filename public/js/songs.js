// Modo música: predefinições para tocar junto com uma faixa.
// Guarda só fatos musicais (tom, andamento e sequência de acordes). Nenhuma melodia é transcrita:
// a pessoa toca a melodia de ouvido, por cima da harmonia certa.
import { pc12 } from './util.js';
import { pcName, flatFor, buildChord } from './theory.js';

// Intervalos com quatro vozes: tríades dobram a fundamental na oitava (a seção de harmonia sempre tem quatro vozes).
const QUAL = {
  maj:  { iv: [0, 4, 7, 12], suffix: '' },
  min:  { iv: [0, 3, 7, 12], suffix: 'm' },
  maj7: { iv: [0, 4, 7, 11], suffix: 'maj7' },
  m7:   { iv: [0, 3, 7, 10], suffix: 'm7' },
  dom7: { iv: [0, 4, 7, 10], suffix: '7' },
};

/*
  Cada acorde: [distância em semitons da tônica, qualidade, grau]. Um acorde por compasso, em loop.
  Os acordes vão para as quatro direções do stick esquerdo, na ordem da música: ↑ → ↓ ←.
  Fontes: tom e andamento pela análise do Spotify (Tunebat e SongBPM); acordes por transcrição automática (Chordify).
*/
export const SONGS = {
  wtl: {
    title: 'Want To Love', artist: 'Aloboi', version: 'Just Raw',
    key: 8, scale: 'major', bpm: 120, style: 'electro',
    chords: [[5, 'maj7', 'IVmaj7'], [7, 'maj', 'V'], [9, 'maj', 'VI'], [4, 'maj', 'III']],
    sound: { inst: 'synth', harm: 'pad', bass: 'synth', kit: 'tr808' },
  },
  gmm: {
    title: 'Give Me More', artist: 'Aloboi', version: 'Just Rawer',
    key: 1, scale: 'major', bpm: 120, style: 'electro',
    chords: [[5, 'maj7', 'IVmaj7'], [5, 'min', 'iv'], [0, 'maj', 'I'], [4, 'maj', 'III']],
    sound: { inst: 'synth', harm: 'pad', bass: 'synth', kit: 'tr808' },
  },
};
export const SONG_SOURCE = 'Tom e andamento: análise do Spotify. Acordes: transcrição automática, pode haver pequenas diferenças da gravação.';

/** Acorde i da música, no tom atual (mudar o tom transpõe a música inteira). Mesmo formato de buildChord. */
export function songChord(song, i, key) {
  const [rel, q, deg] = song.chords[i % song.chords.length];
  const rootPc = pc12(key + rel), Q = QUAL[q];
  return { rootPc, iv: Q.iv, roman: deg, name: pcName(rootPc, flatFor(key, song.scale)) + Q.suffix };
}
/** Posição no anel do stick: acorde i vai para a direção cardeal i (↑ → ↓ ←). */
export const songSlot = i => (i % 4) * 2;

// Graus da escala por utilidade para improvisar em cima da música: I, V, vi, ii, IV, iii, vii.
const EXTRA_PREF = [0, 4, 5, 1, 3, 2, 6];
/**
  Outros acordes do tom, para as diagonais do anel (↗ ↘ ↙ ↖): graus da escala que a música não usa.
  Conta como repetido o acorde com a mesma fundamental e a mesma terça (IV e IVmaj7, por exemplo);
  com a terça trocada é outro acorde (o III maior da música e o iii menor do tom, por exemplo).
*/
export function songExtras(song, key) {
  const used = song.chords.map((_, i) => songChord(song, i, key)), out = [];
  for (const d of EXTRA_PREF) {
    const ch = buildChord(d, key, song.scale);
    if (!used.some(u => u.rootPc === ch.rootPc && u.iv[1] === ch.iv[1])) out.push(ch);
    if (out.length === 4) break;
  }
  return out;
}
