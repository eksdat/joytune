// Gravação da saída master e entrega de arquivos.
import { fmtTime } from './util.js';
import { E } from './audio.js';
import { say, emit, changed } from './bus.js';

/** Baixa um arquivo gerado no navegador (gravação ou configuração). */
export function saveFile(filename, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export const recs = [];
export const rec = { mr: null, start: 0 };
function recMime() {
  if (!window.MediaRecorder) return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* tenta o próximo */ } }
  return '';
}
export async function toggleRecord() {
  if (rec.mr) { rec.mr.stop(); return; }
  if (!E.ready || E.ctx.state !== 'running') { const ok = await E.init().catch(() => false); if (!ok) { say('O navegador não liberou o som. Clique em Ativar som.'); return; } }
  const mime = recMime(); if (mime === null || !E.recDest) { say('Este navegador não grava áudio.'); return; }
  let mr;
  try { mr = new MediaRecorder(E.recDest.stream, mime ? { mimeType: mime } : undefined); } catch (e) { say('Não foi possível começar a gravar.'); return; }
  const chunks = [];
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  mr.onstop = () => {
    const type = mr.mimeType || mime || 'audio/webm', blob = new Blob(chunks, { type }), dur = (performance.now() - rec.start) / 1000, ext = type.includes('mp4') ? 'mp4' : 'webm';
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    recs.unshift({ name: `Gravação das ${p2(d.getHours())}:${p2(d.getMinutes())}`, file: `joytune-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.${ext}`, dur, blob, url: URL.createObjectURL(blob), size: blob.size });
    rec.mr = null; changed('recs'); changed('transport');
    say(`Gravação salva (${fmtTime(dur)}).`, 'Ver gravações', () => emit('open', 'recs'));
  };
  rec.mr = mr; rec.start = performance.now(); mr.start(250); changed('transport');
}
export function removeRec(idx) {
  const [r] = recs.splice(idx, 1); changed('recs'); changed('transport');
  say('Gravação excluída.', 'Desfazer', () => { recs.splice(idx, 0, r); changed('recs'); changed('transport'); });
}
