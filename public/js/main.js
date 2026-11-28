// JoyTune: ponto de entrada. Liga as camadas (entrada → música → áudio) à interface e roda os dois laços:
// leitura do controle (~250 Hz, independente da tela) e desenho (60 quadros/s, só leitura do estado).
import { $, IN_FRAME } from './util.js';
import { voiceChord } from './theory.js';
import { cfg, encodePreset, decodePreset, extractCode } from './config.js';
import { E } from './audio.js';
import { P, CAL, F, cal, KB, KB_HIT, KB_PLAY_KEYS, getPad, startCal } from './input.js';
import { S, R, poll, setChordSlot, tapTempo, releaseAll, ringSlots, setStyle, setChordSet, toggleMetro, startRecording, loopRecord, loopUndo, loopClear, toggleRhythm } from './music.js';
import { recs, toggleRecord } from './recorder.js';
import { on, say } from './bus.js';
import { createSchematic } from './ui/schematic.js';
import * as shell from './ui/shell.js';
import { initHarmony, renderHarmony, updateHarmony } from './ui/harmony.js';
import { renderMixer, syncMixer, updateMixer } from './ui/mixer.js';
import { initTouch, renderTouch, updateTouch, releaseTouch } from './ui/touchpad.js';
import { initInstall, renderInstall } from './ui/install.js';
import { initSettings, openSettings, settingsOpen, renderSettings, renderMap, updateSettings, updateLatency, applyCode } from './ui/settings.js';

/* ---------- Interface ---------- */
const schem = createSchematic($('#diagram'), $('#schem'), $('#labels'));
const openRecs = () => { shell.renderRecs(); shell.openDialog('dlg-recs'); };
function renderAll() {
  schem.build(F().layout, F().glyphs, shell.slotLabel);
  shell.renderCenterKeys(); shell.renderLegend(() => openSettings('map'));
  shell.renderTransport(); shell.renderConnection(); shell.renderGate();
  renderHarmony(); renderMixer(); renderTouch();
  if (settingsOpen()) renderSettings();
}
on('notify', shell.notify);
on('cal', shell.onCal);
on('open', what => { if (what === 'recs') openRecs(); });
on('change', what => {
  if (what === 'transport') { shell.renderTransport(); renderHarmony(); }
  else if (what === 'harmony') { renderHarmony(); renderTouch(); }
  else if (what === 'pad-mode') { shell.renderConnection(); shell.renderGate(); }
  else if (what === 'mixer') syncMixer();
  else if (what === 'map') { if (settingsOpen()) renderMap(); }
  else if (what === 'recs') { shell.renderRecs(); shell.renderTransport(); }
  else renderAll();
});
on('pad', connected => {
  renderAll();
  if (!connected) { say('Controle desconectado.'); return; }
  if (!P.standard && !CAL[P.id]) say(`${P.name} usa um mapa não padrão: os botões podem estar trocados.`, 'Calibrar', () => startCal());
  else say(`${P.name} conectado.`);
});

/* ---------- Áudio: só começa depois de um gesto ---------- */
let latWarned = false;
// Celular: tocar mesmo com o iPhone no silencioso e não deixar a tela apagar no meio da música
let wake = null;
async function keepAwake() { try { if ('wakeLock' in navigator && !document.hidden && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { wake = null; } }
async function tryStart() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* navegador sem Audio Session API */ }
  const ok = await E.init().catch(e => { console.error(e); return false; });
  if (ok) { getPad(); setTimeout(checkLatency, 500); keepAwake(); }
  else say('O navegador não liberou o som. Clique em Ativar som de novo.');
  shell.renderGate(); shell.renderConnection();
  return ok;
}
function checkLatency() {
  const l = updateLatency(); if (!l || latWarned) return;
  if (l.out > 50) { latWarned = true; say(`A saída de áudio está com ${Math.round(l.out)} ms de atraso. Com fone Bluetooth é comum; com fio fica melhor.`); }
}
const isTyping = t => t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable || t.getAttribute?.('role') === 'slider');
document.addEventListener('pointerdown', () => { if (!E.ready) tryStart(); }, { capture: true });
document.addEventListener('keydown', e => { if (!E.ready && !isTyping(e.target)) tryStart(); }, { capture: true });
$('#btn-start').addEventListener('click', () => tryStart());

/* ---------- Teclado ---------- */
window.addEventListener('keydown', e => {
  if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || !E.ready) return;
  const c = e.code;
  if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (!S.keyboardMode && !P.id && KB_PLAY_KEYS.has(c)) { S.keyboardMode = true; shell.renderConnection(); shell.renderGate(); }
  KB.add(c); KB_HIT.add(c);
  if (/^Digit[1-8]$/.test(c)) { const n = Number(c.slice(5)) - 1, slots = ringSlots(); if (n < slots.length) setChordSlot(slots[n], false); }
  if (c === 'KeyT') tapTempo();
  if (c === 'KeyN') toggleMetro();
  if (c === 'KeyO') loopRecord();
  if (e.key === '?') openSettings('keys');
});
window.addEventListener('keyup', e => KB.delete(e.code));
window.addEventListener('blur', () => { KB.clear(); releaseAll(); });

/* ---------- Laços ---------- */
function inputLoop() { try { poll(); } catch (e) { console.error(e); } setTimeout(inputLoop, 0); }
for (const ev of ['gamepadrawinputchanged', 'rawgamepadinputchange']) window.addEventListener(ev, () => { try { poll(); } catch (e) { /* segue no laço */ } });
window.addEventListener('gamepadconnected', () => getPad());
window.addEventListener('gamepaddisconnected', e => { if (e.gamepad && e.gamepad.index === P.index) P.index = null; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); releaseTouch(); } else if (E.ready) { E.resume(); keepAwake(); } });
// iOS só libera o áudio em alguns gestos: tenta de novo ao soltar o dedo
document.addEventListener('touchend', () => { if (E.ready && E.ctx.state !== 'running') E.resume(); }, { capture: true, passive: true });

function frame(now) {
  const vp = S.vpad;
  schem.update(vp, shell.cuesNow());
  shell.updateCenterKeys(vp); shell.updateNow(now, vp);
  updateHarmony(); updateMixer(); updateSettings(vp); updateTouch();
  requestAnimationFrame(frame);
}
const wrap = document.querySelector('.diagram-wrap');
new ResizeObserver(() => schem.setCompact(wrap.clientWidth < 660)).observe(wrap);

/* ---------- Início ---------- */
shell.initTopBar({ openSettings, openRecs }); shell.initTabs(); shell.initDialogs();
$('#shape-set').addEventListener('click', () => openSettings('guitar'));
initHarmony(); initSettings(); initTouch(); initInstall();
renderAll();
requestAnimationFrame(frame);
inputLoop();
setInterval(() => { if (settingsOpen()) updateLatency(); }, 1000);
const hashCode = extractCode(location.hash); if (hashCode) applyCode(hashCode, 'link');

// PWA: cache offline fora do quadro de pré-visualização
if ('serviceWorker' in navigator && !IN_FRAME && window.isSecureContext && location.protocol !== 'file:') {
  let swReload = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (swReload) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    // Aplica a versão que estiver esperando na hora do clique: se outra mais nova chegou depois do aviso,
    // a antiga já foi descartada pelo navegador. Se a nova ainda está baixando, aplica quando terminar.
    const apply = () => {
      swReload = true;
      (function go() { if (reg.waiting) reg.waiting.postMessage('skipWaiting'); else if (reg.installing) reg.installing.addEventListener('statechange', go, { once: true }); })();
      // Às vezes o navegador segura a troca enquanto a versão antiga ainda atende esta aba; nesse caso ela entra na próxima abertura.
      setTimeout(() => { if (!document.hidden) say('A versão nova entra quando você fechar e abrir o JoyTune de novo.'); }, 5000);
    };
    // Versão nova pronta: o aviso some sozinho, então o botão "Atualizar" fica na barra até o usuário usar.
    const offer = () => {
      const btn = $('#btn-update'); if (!btn.hidden) return;
      btn.hidden = false; btn.onclick = apply; say('Nova versão disponível.', 'Atualizar', apply);
    };
    const track = w => w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(); });
    // Baixada numa visita anterior e ainda esperando: oferece de novo a cada abertura. Ainda baixando: acompanha.
    if (reg.waiting && navigator.serviceWorker.controller) offer();
    else if (reg.installing) track(reg.installing);
    reg.addEventListener('updatefound', () => { if (reg.installing) track(reg.installing); });
    // App instalado costuma ficar aberto por dias: procura versão nova sempre que volta para a frente.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => { /* segue sem modo offline */ });
}

// Acesso para testes automáticos e depuração
window.__joytune = { E, S, P, R, cal, recs, schem, setStyle, setChordSet, get cfg() { return cfg; }, get CAL() { return CAL; }, poll, tryStart, setChordSlot, toggleRecord, startRecording, loopRecord, loopUndo, loopClear, toggleRhythm, toggleMetro, startCal, encodePreset, decodePreset, applyCode, voiceChord, renderSettings };
