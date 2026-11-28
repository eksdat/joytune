// Ajustes: controle, funções dos botões, som, compartilhar e ajuda.
import { $, el, IN_FRAME } from '../util.js';
import { ACTIONS, GROUPS, FAMILIES, DEFAULT_MAP, STRING_GROUPS, actionText } from '../mapping.js';
import { cfg, save, clone, sanitize, replaceCfg, encodePreset, decodePreset, extractCode, DEFAULT_TRIG, DEFAULT_GTR } from '../config.js';
import { TUNINGS } from '../fretboard.js';
import { E } from '../audio.js';
import { P, CAL, F, TRIG, trigCurve, startCal, startLearn, cancelLearn, learn, bindLabel } from '../input.js';
import { applyEngine, isStrings, applyGuitar } from '../music.js';
import { saveFile } from '../recorder.js';
import { say, changed } from '../bus.js';
import { openDialog } from './shell.js';
import { renderInstall } from './install.js';

let pane = 'pad';
const dbTxt = v => (v > 0 ? `+${v} dB` : v < 0 ? `−${-v} dB` : '0 dB');
const GTR_UI = [['g-gain', 'gain', v => `${v}%`], ['g-bass', 'bass', dbTxt], ['g-mid', 'mid', dbTxt], ['g-treble', 'treble', dbTxt],
  ['g-chorus', 'chorus', v => (v ? `${v}%` : 'Desligado')], ['g-trem', 'trem', v => (v ? `${v}%` : 'Desligado')],
  ['g-strum', 'strum', v => (v < 34 ? 'Lenta' : v > 66 ? 'Rápida' : 'Normal')]];
function renderGuitar() {
  for (const [id, k, fmt] of GTR_UI) { $('#' + id).value = cfg.gtr[k]; $('#go' + id.slice(1)).textContent = fmt(cfg.gtr[k]); }
  $('#g-capo').value = String(cfg.gtr.capo); $('#g-tuning').value = cfg.gtr.tuning;
}
export function openSettings(p) { selectPane(p || pane); renderSettings(); openDialog('dlg-settings'); if (pane === 'share') renderShare(); }
export const settingsOpen = () => $('#dlg-settings').open;
export const currentPane = () => pane;

function selectPane(p) {
  pane = p;
  document.querySelectorAll('#dlg-settings .snav [role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.pane === p)));
  document.querySelectorAll('#dlg-settings .spane').forEach(s => { s.hidden = s.dataset.pane !== p; });
  if (p === 'share') renderShare();
  if (p === 'app') renderInstall();
}

export function initSettings() {
  document.querySelectorAll('#dlg-settings .snav [role=tab]').forEach(b => b.addEventListener('click', () => selectPane(b.dataset.pane)));
  $('#dlg-settings').addEventListener('close', () => { if (learn.active) cancelLearn(); });
  $('#fam').addEventListener('change', e => { cfg.family = e.target.value; save(); changed('all'); });
  $('#cal-start').addEventListener('click', () => startCal());
  $('#map-reset').addEventListener('click', () => {
    const before = clone(cfg.map); cfg.map = clone(DEFAULT_MAP); save(); changed('all');
    say('Funções padrão restauradas.', 'Desfazer', () => { cfg.map = before; save(); changed('all'); });
  });
  // Gatilhos
  const TRIG_UI = [['r-tsens', 'sens'], ['r-tdz', 'dz'], ['r-tmax', 'max'], ['r-tdig', 'digital']];
  for (const [id, k] of TRIG_UI) $('#' + id).addEventListener('input', e => { cfg.trig[k] = Number(e.target.value); save(); renderTrig(); });
  $('#trig-reset').addEventListener('click', () => { cfg.trig = clone(DEFAULT_TRIG); save(); renderTrig(); say('Gatilhos de volta ao padrão.'); });
  // Guitarra
  for (const [id, k] of GTR_UI) $('#' + id).addEventListener('input', e => { cfg.gtr[k] = Number(e.target.value); save(); applyGuitar(); renderGuitar(); });
  const capo = $('#g-capo'); for (let i = 0; i <= 7; i++) { const o = el('option', null, i ? `Casa ${i}` : 'Sem capotraste'); o.value = String(i); capo.append(o); }
  capo.addEventListener('change', () => { cfg.gtr.capo = Number(capo.value); save(); changed('harmony'); });
  const tun = $('#g-tuning'); for (const [k, label] of Object.entries(TUNINGS)) { const o = el('option', null, label); o.value = k; tun.append(o); }
  tun.addEventListener('change', () => { cfg.gtr.tuning = tun.value; save(); changed('harmony'); });
  $('#g-reset').addEventListener('click', () => { cfg.gtr = clone(DEFAULT_GTR); save(); applyGuitar(); renderGuitar(); changed('harmony'); say('Guitarra de volta ao padrão.'); });
  $('#r-swing').addEventListener('input', e => { cfg.swing = Number(e.target.value) / 100; $('#o-swing').textContent = `${e.target.value}%`; save(); });
  let roomTimer = 0;
  $('#r-room').addEventListener('input', e => { cfg.room = Number(e.target.value); $('#o-room').textContent = `${cfg.room}%`; save(); clearTimeout(roomTimer); roomTimer = setTimeout(() => E.setRoom(cfg.room), 200); });
  $('#count-in').addEventListener('change', e => { cfg.countIn = e.target.checked; save(); });
  $('#delay-time').addEventListener('change', e => { cfg.delayT = Number(e.target.value); save(); E.setDelayTime(); });
  $('#share-copy').addEventListener('click', async () => {
    const v = $('#share-link').value;
    try { await navigator.clipboard.writeText(v); say(IN_FRAME ? 'Código copiado.' : 'Link copiado.'); } catch (e) { $('#share-link').select(); say('Texto selecionado. Copie com Ctrl+C ou Cmd+C.'); }
  });
  $('#share-apply').addEventListener('click', async () => {
    const code = extractCode($('#share-in').value);
    if (!code) { say('Cole um link do JoyTune ou um código que comece com z ou j.'); return; }
    if (await applyCode(code, 'paste')) { $('#share-in').value = ''; renderShare(); }
  });
  $('#file-export').addEventListener('click', () => saveFile('configuracao.joytune.json', new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' })));
  $('#file-import').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try { const o = JSON.parse(await f.text()); await applyCode(await encodePreset(sanitize(o)), 'file'); renderShare(); } catch (err) { say('Arquivo inválido: não é uma configuração do JoyTune.'); }
    e.target.value = '';
  });
}

/** Aplica uma configuração recebida (link, código ou arquivo). Tudo passa pela validação em sanitize(). */
export async function applyCode(code, source) {
  let o; try { o = await decodePreset(code); } catch (e) { say('Não foi possível ler esse link ou código.'); return false; }
  const before = clone(cfg);
  replaceCfg(sanitize(o)); applyEngine(); changed('all');
  say(source === 'link' ? 'Configuração do link aplicada.' : 'Configuração aplicada.', 'Desfazer', () => { replaceCfg(before); applyEngine(); changed('all'); });
  return true;
}

async function renderShare() {
  const code = await encodePreset(cfg);
  $('#share-label').textContent = IN_FRAME ? 'Código da configuração' : 'Link';
  $('#share-link').value = IN_FRAME ? code : `${location.origin}${location.pathname}#p=${code}`;
}

export function renderSettings() {
  // Controle
  $('#pad-name').textContent = P.id ? P.name : 'Nenhum controle conectado';
  $('#pad-sub').textContent = !P.id ? 'Aperte um botão do controle para o navegador reconhecê-lo.' : CAL[P.id] ? 'Calibrado neste navegador.' : P.standard ? 'Mapa padrão reconhecido pelo navegador.' : 'Mapa não padrão: calibre para acertar os botões.';
  $('#cal-start').textContent = P.id && CAL[P.id] ? 'Calibrar de novo' : 'Calibrar controle';
  const fam = $('#fam');
  fam.replaceChildren(...[['auto', `Automático${P.id ? `: ${FAMILIES[P.vendor].short}` : ''}`], ...Object.entries(FAMILIES).map(([k, f]) => [k, f.label])].map(([v, l]) => { const o = el('option', null, l); o.value = v; return o; }));
  fam.value = cfg.family;
  const tester = $('#tester'); tester.replaceChildren();
  F().names.forEach((n, i) => { const t = el('span', 'key', n); t.id = 'tk-' + i; tester.append(t); });
  ['Stick E', 'Stick D'].forEach((n, i) => { const t = el('span', 'key', n); t.id = 'tks-' + i; tester.append(t); });
  renderMap(); renderTrig();
  // Som
  const sw = Math.round(cfg.swing * 100); $('#r-swing').value = sw; $('#o-swing').textContent = `${sw}%`;
  $('#r-room').value = cfg.room; $('#o-room').textContent = `${cfg.room}%`; $('#delay-time').value = String(cfg.delayT); $('#count-in').checked = cfg.countIn;
  renderGuitar(); renderHelp();
}

export function renderMap() {
  const wrap = $('#map-list'); wrap.replaceChildren();
  const strings = isStrings(), all = ACTIONS.map(a => actionText(a, strings));
  for (const [gid, label0] of Object.entries(GROUPS)) {
    const label = (strings && STRING_GROUPS[gid]) || label0;
    const acts = all.filter(a => a.group === gid); if (!acts.length) continue;
    wrap.append(el('h4', null, label));
    for (const a of acts) {
      const isL = learn.active && learn.action === a.id, row = el('div', 'map-row' + (isL ? ' learning' : ''));
      const n = el('div', 'map-name', a.label); n.append(el('span', 'muted', a.hint));
      const btn = el('button', 'btn', isL ? 'Cancelar' : 'Alterar'); btn.type = 'button';
      btn.setAttribute('aria-label', `${isL ? 'Cancelar troca de' : 'Alterar botão de'} ${a.label}`);
      btn.onclick = () => isL ? cancelLearn() : startLearn(a.id);
      row.append(n, el('span', 'key', isL ? (a.kind === 'stick' ? 'Mova o stick' : 'Aperte…') : bindLabel(cfg.map[a.id])), btn);
      wrap.append(row);
    }
  }
}

function renderHelp() {
  const tb = $('#help-table'); tb.replaceChildren(); const L = k => bindLabel(cfg.map[k]);
  const rows = isStrings() ? [   // Guitarra e Violão
    [L('airLead'), 'Batida para baixo, do grave ao agudo. Puxe mais rápido para tocar mais forte.'],
    [L('airSection'), 'Batida para cima, nas quatro cordas mais agudas.'],
    [[1, 2, 3, 4].map(n => L('note' + n)).join(' '), 'Dedilhado: bordão (a corda do baixo do acorde), 3ª, 2ª e 1ª corda, como polegar, indicador, médio e anelar.'],
    [L('chordStick'), 'Escolhe o acorde. A forma dele no braço aparece no painel Harmonia.'],
    [L('register'), 'Forma aguda: enquanto segura, o acorde mais alto no braço.'],
    [L('exprStick'), 'Para os lados: curva de altura. Para cima: vibrato. Para baixo: abafa com a mão.'],
    [L('fall'), 'Abafa todas as cordas.'],
    [L('jam'), 'Jam: ritmo com progressão de acordes automática.'],
    ['D-pad', 'Baixo: bumbo. Esquerda: caixa. Direita: chimbal. Cima: chimbal aberto.'],
    [L('rhythm'), 'Liga e desliga o ritmo.'], [L('mode'), 'Troca o timbre (Limpa e Drive na guitarra, Nylon e Aço no violão).'],
    [L('record'), `Grava e para. ${L('rhythm')} e ${L('mode')} juntos fazem o mesmo.`],
  ] : [
    [[1, 2, 3, 4].map(n => L('note' + n)).join(' '), 'Notas, da mais grave para a mais aguda. Segure para tocar. No modo Acorde, nenhuma nota sai da harmonia.'],
    [L('airLead'), 'Fôlego: mais pressão, mais força e brilho. Com ele apertado, a nota continua depois de soltar o botão. No fim do curso o som fica rouco.'],
    [L('register'), 'Oitava acima enquanto estiver apertado.'],
    [L('exprStick'), 'Para os lados: curva de altura. Para cima: vibrato. Para baixo: som abafado.'],
    [L('fall'), 'Queda: a nota cai e some.'],
    [L('chordStick'), 'Escolhe o acorde em 8 direções. O acorde fica quando você solta.'],
    [L('airSection'), 'Sopra o acorde atual com o timbre do canal Harmonia.'],
    [L('jam'), 'Jam: ritmo com progressão de acordes automática.'],
    ['D-pad', 'Baixo: bumbo. Esquerda: caixa. Direita: chimbal. Cima: chimbal aberto.'],
    [L('drumBank'), 'Enquanto apertado, o D-pad toca tom, palma, shaker e prato.'],
    [L('rhythm'), 'Liga e desliga o ritmo.'], [L('mode'), 'Troca o instrumento do solo.'],
    [L('record'), `Grava e para. ${L('rhythm')} e ${L('mode')} juntos fazem o mesmo.`],
  ];
  for (const [k, v] of rows) { const tr = el('tr'); tr.append(el('td', null, k), el('td', null, v)); tb.append(tr); }
}

const sensWord = v => v < 35 ? 'Pede mais pressão' : v <= 65 ? 'Normal' : 'Reage a toque leve';
function renderTrig() {
  const t = cfg.trig;
  $('#r-tsens').value = t.sens; $('#o-tsens').textContent = sensWord(t.sens);
  $('#r-tdz').value = t.dz; $('#o-tdz').textContent = `${t.dz}%`;
  $('#r-tmax').value = t.max; $('#o-tmax').textContent = `${t.max}% do curso`;
  $('#r-tdig').value = t.digital; $('#o-tdig').textContent = `${t.digital}%`;
  $('#tt-l0').textContent = F().names[6]; $('#tt-l1').textContent = F().names[7];
}
const lastTrig = {};
function setOnce(sel, prop, v) { if (lastTrig[sel + prop] !== v) { const e = $(sel); if (prop === 'text') e.textContent = v; else if (prop === 'hidden') e.hidden = v; else e.style.width = v; lastTrig[sel + prop] = v; } }

/** Por quadro, com os ajustes abertos: teste ao vivo dos botões e latência. */
export function updateSettings(vp) {
  if (!settingsOpen()) return;
  if (pane === 'pad') {
    for (let i = 0; i <= 16; i++) { const t = document.getElementById('tk-' + i); if (t) t.classList.toggle('on', !!vp && vp.b[i] > .5); }
    for (const i of [0, 1]) { const t = document.getElementById('tks-' + i); if (t) t.classList.toggle('on', !!vp && Math.hypot(vp.a[i * 2], vp.a[i * 2 + 1]) > .4); }
    // Gatilhos: tipo detectado e medidor ao vivo (o que entra e o fôlego que sai)
    const kind = !P.id ? 'Conecte um controle para ajustar os gatilhos.' : TRIG.digital ? 'Os gatilhos deste controle são digitais: só ligado e desligado. Escolha quanto fôlego sai ao apertar.'
      : TRIG.analog ? 'Gatilhos analógicos: a pressão controla o fôlego. Ajuste como ela vira força no som.' : 'Aperte um gatilho até o fim, devagar, para o JoyTune saber se ele é analógico.';
    setOnce('#trig-kind', 'text', kind);
    setOnce('#trig-analog', 'hidden', TRIG.digital); setOnce('#trig-digital', 'hidden', !TRIG.digital);
    for (const n of [0, 1]) { const raw = TRIG.raw[n]; setOnce('#tt-r' + n, 'w', `${Math.round(raw * 100)}%`); setOnce('#tt-o' + n, 'w', `${Math.round(trigCurve(raw) * 100)}%`); }
  }
}
export function updateLatency() {
  if (!E.ready) return;
  const input = P.pollDt / 2, base = (E.ctx.baseLatency || 0) * 1000, out = (E.ctx.outputLatency || 0) * 1000, total = input + base + out;
  const f = v => `${v.toFixed(1).replace('.', ',')} ms`;
  $('#lat-in').textContent = f(input); $('#lat-buf').textContent = f(base); $('#lat-out').textContent = f(out); $('#lat-total').textContent = `${Math.round(total)} ms`;
  return { total, out };
}
