// Timbres e estilos: só dados, sem áudio.
export const LEAD = {
  sax:       { label: 'Sax alto', base: 55, h: [1,.72,.5,.42,.33,.25,.2,.15,.12,.1,.08,.06,.05,.04], uni: 5, uniMix: .3, f1: [600,1.2,6], f2: [1500,2,5], cut: [700,5200], cc: .9, q: .8, noise: .045, porta: .02, av: 9, avr: 5.3, gain: .5 },
  trumpet:   { label: 'Trompete', base: 58, h: [1,.9,.8,.62,.5,.4,.32,.25,.2,.16,.12,.1,.08,.06,.05,.04], uni: 4, uniMix: .25, f1: [1200,1.5,7], f2: [2600,2.2,3], cut: [420,8000], cc: 1.7, q: 1, noise: .02, porta: .015, av: 6, avr: 5.6, gain: .42 },
  clarinet:  { label: 'Clarinete', base: 50, h: [1,.03,.7,.03,.45,.02,.26,.02,.15,.01,.08], uni: 3, uniMix: .2, f1: [1400,1.2,3], f2: [2800,2,2], cut: [900,5000], cc: 1, q: .7, noise: .03, porta: .02, av: 5, avr: 5.2, gain: .55 },
  flute:     { label: 'Flauta', base: 67, h: [1,.25,.08,.04,.02], uni: 3, uniMix: .3, f1: [900,1,0], f2: [2000,1,0], cut: [2500,7000], cc: 1, q: .5, noise: .14, porta: .025, av: 14, avr: 5, gain: .6 },
  harmonica: { label: 'Gaita', base: 60, h: [1,.6,.7,.5,.45,.35,.3,.2,.18,.12], uni: 9, uniMix: .7, f1: [1100,1.3,4], f2: [2400,2,3], cut: [900,6000], cc: 1.1, q: .9, noise: .05, porta: .012, av: 0, avr: 5, gain: .42 },
  violin:    { label: 'Violino', base: 60, h: [1,.5,.33,.25,.2,.17,.14,.12,.11,.1,.09,.08,.07,.06,.05,.04], uni: 6, uniMix: .35, f1: [300,1.4,6], f2: [2800,1.6,6], cut: [1500,9000], cc: 1, q: .6, noise: .025, porta: .035, av: 18, avr: 6, avDelay: .25, gain: .4 },
  synth:     { label: 'Synth lead', base: 55, type: 'sawtooth', uni: 14, uniMix: .8, f1: [800,1,0], f2: [2000,1,0], cut: [300,7000], cc: 1.2, q: 6, noise: 0, porta: .05, av: 0, avr: 6, gain: .3 },
};
export const HARM = {
  brass:   { label: 'Metais', h: [1,.8,.65,.5,.4,.32,.25,.2,.15,.12,.1,.08], uni: 7, att: .025, rel: .14, cut: [500,4800], q: .9, gain: .2, hitDec: .22 },
  epiano:  { label: 'Piano elétrico', fm: true, att: .002, rel: .4, cut: [2600,6500], q: .3, gain: .32, hitDec: 1.6 },
  organ:   { label: 'Órgão', h: [1,.85,.6,.55,0,.4,0,.3], uni: 0, att: .006, rel: .06, cut: [3500,7000], q: .3, gain: .16, trem: true, hitDec: 0 },
  strings: { label: 'Cordas', h: [1,.5,.33,.25,.2,.17,.14,.12,.11,.1,.09,.08], uni: 9, att: .28, rel: .7, cut: [900,6500], q: .5, gain: .2, hitDec: 0 },
  pad:     { label: 'Pad', h: [1,.45,.25,.15,.1,.06], uni: 12, att: .5, rel: 1.2, cut: [400,3200], q: .6, gain: .22, hitDec: 0 },
};
/*
  Modo Guitarra e modo Violão: timbres das cordas. play: em qual modo aparece.
  t60: segundos até a corda Sol cair 60 dB (graves duram mais); bright: palhetada e corda mais brilhantes;
  pick: posição da palheta na corda (perto do cavalete = mais fino); body: ressonâncias da caixa ou do amplificador.
*/
export const PLAY_MODES = { melody: 'Melodia', guitar: 'Guitarra', acoustic: 'Violão' };
export const STRINGS = {
  clean: { label: 'Limpa', play: 'guitar', t60: 6, bright: .55, pick: .1, gain: .2, drive: 1.2, hp: 90, lp: 5200, peaks: [[220, .9, 2], [1800, 1, 2.5]] },
  drive: { label: 'Drive', play: 'guitar', t60: 7, bright: .5, pick: .1, gain: .2, drive: 7, hp: 110, lp: 4300, peaks: [[820, .8, 4], [3200, 1.2, -3]] },
  nylon: { label: 'Nylon', play: 'acoustic', t60: 3.4, bright: .3, pick: .19, gain: .29, drive: 0, hp: 70, lp: 7000, peaks: [[105, 1.3, 5], [225, 1.6, 3], [3800, .8, -4]] },
  steel: { label: 'Aço', play: 'acoustic', t60: 5.5, bright: .62, pick: .12, gain: .26, drive: 0, hp: 80, lp: 11000, peaks: [[120, 1.2, 4], [2600, 1, 2.5]] },
};
export const BASS = { upright: { label: 'Acústico' }, electric: { label: 'Elétrico' }, synth: { label: 'Synth' } };
export const KITS = { acoustic: { label: 'Acústica', lp: 16000 }, tr808: { label: 'Eletrônica', lp: 16000 }, lofi: { label: 'Lo-fi', lp: 5200 } };
/*
  Batidas. p: bateria em 16 passos (x forte, o fraco). bass: [passo, nota do acorde (0 fundamental, 1 terça, 2 quinta,
  3 sétima ou oitava), oitava, duração em passos]. comp: ataques da harmonia [passo, duração, força].
  strum: batida automática da guitarra e do violão (D para baixo, U para cima; minúscula = mais leve).
  prog: direções do stick que a Jam percorre, um acorde por compasso (0 = ↑, 2 = →, 4 = ↓, 6 = ←; ímpares nas diagonais).
  Nas escalas maiores [0, 2, 4, 6] é I V vi IV; nas menores, i ♭VI ♭III ♭VII. sound: timbres que combinam com o estilo.
*/
export const STYLES = {
  pop:     { label: 'Pop', bpm: 100, swing: .5, strum: 'D...D.U...U.D.U.', prog: [0, 2, 4, 6], sound: { kit: 'acoustic', bass: 'electric', harm: 'epiano' },
             p: { kick: 'x.......x.x.....', snare: '....x.......x...', hatC: 'x.o.x.o.x.o.x.o.' },
             bass: [[0,0,0,2],[2,0,0,2],[4,0,0,2],[6,0,0,2],[8,0,0,2],[10,0,0,2],[12,2,0,2],[14,0,0,2]], comp: [[0,3,.75],[6,2,.6],[8,3,.7],[12,2,.6]] },
  rock:    { label: 'Rock', bpm: 120, swing: .5, strum: 'D.D.D.D.D.D.D.D.', prog: [0, 6, 2, 6], sound: { kit: 'acoustic', bass: 'electric', harm: 'organ' },
             p: { kick: 'x.....x.x.......', snare: '....x.......x...', hatC: 'x.o.x.o.x.o.x.o.', crash: 'o...............' },
             bass: [[0,0,0,2],[2,0,0,2],[4,0,0,2],[6,0,0,2],[8,0,0,2],[10,0,0,2],[12,0,0,2],[14,0,0,2]], comp: [[0,6,.75],[8,6,.7]] },
  funk:    { label: 'Funk', bpm: 104, swing: .54, strum: 'D.uDu.D.dU.uD.u.', prog: [0, 0, 6, 0], sound: { kit: 'acoustic', bass: 'electric', harm: 'epiano' },
             p: { kick: 'x.....x...x..x..', snare: '....x..o.o..x..o', hatC: 'xoxoxoxoxoxoxoxo' },
             bass: [[0,0,0,1.5],[3,0,1,1],[6,0,0,1],[8,2,0,1],[10,0,0,1],[11,3,0,1],[14,0,1,1]], comp: [[2,1,.7],[5,1,.55],[10,1,.7],[13,1,.55]] },
  reggae:  { label: 'Reggae', bpm: 76, swing: .56, strum: '..U...U...U...U.', prog: [0, 6, 0, 2], sound: { kit: 'acoustic', bass: 'electric', harm: 'organ' },
             p: { kick: '........x.......', rim: '........x.......', hatC: 'x.o.x.o.x.o.x.o.' },
             bass: [[0,0,0,3],[4,2,0,2],[8,0,0,2],[11,0,0,1],[12,1,0,3]], comp: [[2,1,.75],[6,1,.75],[10,1,.75],[14,1,.75]] },
  hiphop:  { label: 'Hip-hop', bpm: 90, swing: .58, strum: 'D.....D...D.....', prog: [0, 6, 0, 2], sound: { kit: 'acoustic', bass: 'upright', harm: 'epiano' },
             p: { kick: 'x......x..x.....', snare: '....x.......x...', hatC: 'x.o.x.o.x.o.x.o.' },
             bass: [[0,0,0,3],[7,0,0,2],[10,2,0,2]], comp: [[0,14,.7]] },
  house:   { label: 'House', bpm: 124, swing: .5, strum: '..D...D...D...D.', prog: [4, 6, 0, 2], sound: { kit: 'tr808', bass: 'synth', harm: 'epiano' },
             p: { kick: 'x...x...x...x...', clap: '....x.......x...', hatO: '..x...x...x...x.', shaker: 'o.o.o.o.o.o.o.o.' },
             bass: [[2,0,0,1.6],[6,0,0,1.6],[10,0,0,1.6],[14,0,0,1.6]], comp: [[0,1,.7],[3,1,.6],[6,1,.7],[10,1,.6]] },
  lofi:    { label: 'Lo-fi', bpm: 78, swing: .6, strum: 'D.......D...u...', prog: [3, 2, 0, 4], sound: { kit: 'lofi', bass: 'upright', harm: 'epiano' },
             p: { kick: 'x......x..x.....', snare: '....x.......x...', hatC: 'x.o.x.o.x.o.x.o.' },
             bass: [[0,0,0,4],[7,2,0,2],[10,0,0,4]], comp: [[0,7,.6],[8,7,.55]] },
  bossa:   { label: 'Bossa', bpm: 128, swing: .5, strum: 'D..D..D...D.D...', prog: [3, 2, 0, 0], sound: { kit: 'acoustic', bass: 'upright', harm: 'epiano' },
             p: { kick: 'x.....x.x.....x.', rim: 'x..x..x...x.x...', shaker: 'xoooxoooxoooxooo' },
             bass: [[0,0,0,3],[6,2,0,2],[8,0,0,3],[14,2,0,2]], comp: [[0,2,.75],[3,2,.6],[6,2,.7],[10,2,.6],[12,3,.7]] },
  swing:   { label: 'Electro Swing', bpm: 118, swing: .62, strum: 'D...D...D...D...', prog: [0, 4, 3, 2], walk: true, sound: { kit: 'acoustic', bass: 'upright', harm: 'brass' },
             p: { kick: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', hatC: 'o...o...o...o...', hatO: '..x...x...x...x.' },
             comp: [[2,1,.85],[6,1,.7],[10,1,.85],[14,1,.7]] },
};

