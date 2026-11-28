// Ações musicais, mapa padrão e famílias de controle. Só dados.
export const GROUPS = { melody: 'Melodia', air: 'Sopro', expr: 'Expressão', harmony: 'Harmonia', rhythm: 'Ritmo', system: 'Gravação e instrumento' };
export const ACTIONS = [
  { id: 'note1', label: 'Nota 1 (mais grave)', short: 'Notas', hint: 'segure para tocar', group: 'melody', kind: 'btn' },
  { id: 'note2', label: 'Nota 2', short: 'Notas', hint: 'segure para tocar', group: 'melody', kind: 'btn' },
  { id: 'note3', label: 'Nota 3', short: 'Notas', hint: 'segure para tocar', group: 'melody', kind: 'btn' },
  { id: 'note4', label: 'Nota 4 (mais aguda)', short: 'Notas', hint: 'segure para tocar', group: 'melody', kind: 'btn' },
  { id: 'register', label: 'Oitava acima', short: 'Oitava acima', hint: 'enquanto segura', group: 'melody', kind: 'btn' },
  { id: 'airLead', label: 'Fôlego do solo', short: 'Fôlego', hint: 'mais pressão, mais força', group: 'air', kind: 'analog' },
  { id: 'fall', label: 'Queda', short: 'Queda', hint: 'a nota cai e some', group: 'expr', kind: 'btn' },
  { id: 'exprStick', label: 'Expressão', short: 'Expressão', hint: 'lados: curva; cima: vibrato; baixo: abafa', group: 'expr', kind: 'stick' },
  { id: 'airSection', label: 'Seção de harmonia', short: 'Harmonia', hint: 'sopra o acorde atual', group: 'harmony', kind: 'analog' },
  { id: 'chordStick', label: 'Acordes', short: 'Acordes', hint: '8 direções; o acorde fica', group: 'harmony', kind: 'stick' },
  { id: 'jam', label: 'Jam', short: 'Jam', hint: 'ritmo com acordes automáticos', group: 'harmony', kind: 'btn' },
  { id: 'kick', label: 'Bumbo / tom', short: 'Bateria', hint: '↓ bumbo, ← caixa, → chimbal, ↑ aberto', group: 'rhythm', kind: 'btn' },
  { id: 'snare', label: 'Caixa / palma', short: 'Bateria', hint: '↓ bumbo, ← caixa, → chimbal, ↑ aberto', group: 'rhythm', kind: 'btn' },
  { id: 'hatC', label: 'Chimbal / shaker', short: 'Bateria', hint: '↓ bumbo, ← caixa, → chimbal, ↑ aberto', group: 'rhythm', kind: 'btn' },
  { id: 'hatO', label: 'Chimbal aberto / prato', short: 'Bateria', hint: '↓ bumbo, ← caixa, → chimbal, ↑ aberto', group: 'rhythm', kind: 'btn' },
  { id: 'drumBank', label: 'Segundo banco da bateria', short: 'Bateria 2', hint: 'tom, palma, shaker, prato', group: 'rhythm', kind: 'btn' },
  { id: 'rhythm', label: 'Ritmo', short: 'Ritmo', hint: 'liga e desliga', group: 'rhythm', kind: 'btn' },
  { id: 'mode', label: 'Trocar instrumento do solo', short: 'Instrumento', hint: 'próximo timbre', group: 'system', kind: 'btn' },
  { id: 'record', label: 'Gravar', short: 'Gravar', hint: 'ou os dois botões do meio juntos', group: 'system', kind: 'btn' },
  { id: 'loop', label: 'Looper: gravar camada', short: 'Looper', hint: 'grava a partir do próximo compasso', group: 'system', kind: 'btn' },
];
export const ACT = Object.fromEntries(ACTIONS.map(a => [a.id, a]));
// No modo Guitarra/Violão as mesmas ações tocam cordas: os nomes e as dicas mudam, o mapa de botões é o mesmo.
export const STRING_TEXT = {
  note1: { label: 'Bordão (corda do baixo)', short: 'Cordas', hint: 'dedilhado: polegar' },
  note2: { label: '3ª corda', short: 'Cordas', hint: 'dedilhado: indicador' },
  note3: { label: '2ª corda', short: 'Cordas', hint: 'dedilhado: médio' },
  note4: { label: '1ª corda (mais aguda)', short: 'Cordas', hint: 'dedilhado: anelar' },
  register: { label: 'Forma aguda', short: 'Forma aguda', hint: 'enquanto segura: o acorde mais alto no braço' },
  airLead: { label: 'Batida para baixo', short: 'Batida ↓', hint: 'puxe mais rápido para tocar mais forte' },
  airSection: { label: 'Batida para cima', short: 'Batida ↑', hint: 'puxe mais rápido para tocar mais forte', group: 'air' },
  fall: { label: 'Abafar tudo', short: 'Abafar', hint: 'para todas as cordas' },
  exprStick: { hint: 'lados: curva; cima: vibrato; baixo: abafa com a mão' },
  mode: { label: 'Trocar timbre', short: 'Timbre', hint: 'próximo timbre' },
};
export const STRING_GROUPS = { melody: 'Dedilhado', air: 'Batidas' };
/** Nome, nome curto, dica e grupo da ação no modo atual (strings = Guitarra ou Violão). */
export const actionText = (a, strings) => (strings && STRING_TEXT[a.id] ? { ...a, ...STRING_TEXT[a.id] } : a);
export const BTN_ACTIONS = ACTIONS.filter(a => a.kind === 'btn').map(a => a.id);
export const DEFAULT_MAP = {
  note1: { t: 'b', i: 0 }, note2: { t: 'b', i: 2 }, note3: { t: 'b', i: 1 }, note4: { t: 'b', i: 3 },
  register: { t: 'b', i: 5 }, airLead: { t: 'b', i: 7 }, fall: { t: 'b', i: 11 }, exprStick: { t: 's', x: 2, y: 3 },
  airSection: { t: 'b', i: 6 }, chordStick: { t: 's', x: 0, y: 1 }, jam: { t: 'b', i: 10 },
  kick: { t: 'b', i: 13 }, snare: { t: 'b', i: 14 }, hatC: { t: 'b', i: 15 }, hatO: { t: 'b', i: 12 },
  drumBank: { t: 'b', i: 4 }, rhythm: { t: 'b', i: 8 }, mode: { t: 'b', i: 9 }, record: { t: 'b', i: 16 }, loop: null,
};
export const FAMILIES = {
  xbox: { label: 'Xbox e parecidos (GameSir, 8BitDo)', short: 'Xbox', layout: 'asym', names: ['A','B','X','Y','LB','RB','LT','RT','View','Menu','L3','R3','↑','↓','←','→','Central'], glyphs: ['A','B','X','Y'] },
  ps:   { label: 'PlayStation', short: 'PlayStation', layout: 'sym', names: ['✕','○','□','△','L1','R1','L2','R2','Create','Options','L3','R3','↑','↓','←','→','PS'], glyphs: ['cross','circle','square','triangle'] },
  nin:  { label: 'Nintendo (Pro Controller)', short: 'Nintendo', layout: 'asym', names: ['B','A','Y','X','L','R','ZL','ZR','−','+','L3','R3','↑','↓','←','→','Home'], glyphs: ['B','A','Y','X'] },
};
export const GLYPH_TXT = { cross: '✕', circle: '○', square: '□', triangle: '△' };
