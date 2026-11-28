// Esquema técnico do controle em SVG. Só reflete o estado real do controle virtual: nada se mexe sozinho.
import { sv, el } from '../util.js';
import { GLYPH_TXT } from '../mapping.js';

const W = 1200, OX = 100, OY = 20;           // o controle é desenhado num espaço de 1000 e deslocado
const COL_L = 250, COL_R = 950;                        // colunas das legendas (em unidades do viewBox)
const FULL = [0, 84, W, 488];                          // área útil com legendas
const CROP = [250, 92, 700, 486];                      // recorte sem legendas (telas estreitas)

const LAYOUTS = {
  asym: {
    body: 'M500 168C560 168 610 160 650 158C712 155 748 190 762 240C780 300 800 380 806 432C812 486 790 520 752 522C718 524 696 500 676 470C656 440 630 418 600 416L400 416C370 418 344 440 324 470C304 500 282 524 248 522C210 520 188 486 194 432C200 380 220 300 238 240C252 190 288 155 350 158C390 160 440 168 500 168Z',
    ls: [346, 262], rs: [576, 366], dpad: [424, 366], face: [654, 262], guide: [500, 212], back: [449, 262], start: [551, 262],
    lt: [322, 112], rt: [678, 112], lb: [300, 152, -21], rb: [700, 152, 21], touch: null,
    bump: 'M246 200C258 172 290 151 340 150C365 150 385 152 402 156',
    anchors: { lt: [280, 112], lb: [262, 177], ls: [300, 262], dpad: [383, 366], rt: [720, 112], rb: [738, 177], face: [713, 262], rs: [622, 366] },
  },
  sym: {
    body: 'M500 175C580 175 640 168 680 168C735 168 768 200 782 250C800 315 826 405 834 455C842 505 815 535 778 530C745 526 720 495 700 462C680 430 650 412 615 410L385 410C350 412 320 430 300 462C280 495 255 526 222 530C185 535 158 505 166 455C174 405 200 315 218 250C232 200 265 168 320 168C360 168 420 175 500 175Z',
    ls: [412, 352], rs: [588, 352], dpad: [318, 262], face: [682, 262], guide: [500, 352], back: [372, 202], start: [628, 202],
    lt: [318, 118], rt: [682, 118], lb: [304, 158, -16], rb: [696, 158, 16], touch: [500, 236, 168, 92],
    bump: 'M226 214C238 186 268 159 318 159C345 159 372 162 395 165',
    anchors: { lt: [276, 118], lb: [242, 190], dpad: [277, 262], ls: [366, 352], rt: [724, 118], rb: [758, 190], face: [741, 262], rs: [634, 352] },
  },
};
export const SLOTS = {
  lt: { keys: ['b6'], side: 'l' }, lb: { keys: ['b4'], side: 'l' }, ls: { keys: ['s0'], sub: 'b10', side: 'l' }, dpad: { keys: ['b12', 'b13', 'b14', 'b15'], side: 'l' },
  rt: { keys: ['b7'], side: 'r' }, rb: { keys: ['b5'], side: 'r' }, face: { keys: ['b0', 'b1', 'b2', 'b3'], side: 'r' }, rs: { keys: ['s2'], sub: 'b11', side: 'r' },
  back: { keys: ['b8'] }, guide: { keys: ['b16'] }, start: { keys: ['b9'] },
};
const FACE = [[3, 0, -40], [0, 0, 40], [2, -40, 0], [1, 40, 0]];

export function createSchematic(box, svg, labelsEl) {
  const K = {};            // elementos por tecla: b0…b16, s0, s2
  const LB = {};           // legendas e linhas por grupo
  let last = {};           // cache para só tocar no DOM quando o valor muda
  let compact = false, layoutId = '';

  function glyph(g, x, y, parent) {
    const G = sv('g', { class: 'sch-glyph', transform: `translate(${x} ${y})` }, parent);
    if (g === 'cross') { sv('path', { d: 'M-6 -6L6 6M6 -6L-6 6' }, G); }
    else if (g === 'circle') { sv('circle', { r: 6.5 }, G); }
    else if (g === 'square') { sv('rect', { x: -6, y: -6, width: 12, height: 12, rx: 1 }, G); }
    else if (g === 'triangle') { sv('path', { d: 'M0 -7L7 5.5L-7 5.5Z' }, G); }
    else { const t = sv('text', { y: 5, 'text-anchor': 'middle' }, G); t.textContent = g; G.classList.add('txt'); }
    return G;
  }

  function build(lay, glyphs, labelFor) {
    layoutId = lay + glyphs.join('');
    const L = LAYOUTS[lay];
    svg.replaceChildren(); labelsEl.replaceChildren(); last = {};
    for (const k in K) delete K[k];
    const defs = sv('defs', {}, svg);
    const leaders = sv('g', { class: 'sch-leaders' }, svg);
    const g = sv('g', { transform: `translate(${OX} ${OY})` }, svg);
    const key = (k, tag, attrs, parent = g) => { const e = sv(tag, Object.assign({ class: 'sch-key', 'data-k': k }, attrs), parent); K[k] = e; return e; };

    // Gatilhos: contorno + preenchimento proporcional à pressão
    for (const [k, p] of [['b6', L.lt], ['b7', L.rt]]) {
      const id = 'clip-' + k, x = p[0] - 42, y = p[1] - 20;
      sv('rect', { x, y, width: 84, height: 40, rx: 12 }, sv('clipPath', { id }, defs));
      const fill = sv('rect', { class: 'sch-fill', x, y: y + 40, width: 84, height: 0, 'clip-path': `url(#${id})` }, g);
      const out = key(k, 'rect', { x, y, width: 84, height: 40, rx: 12 });
      out.classList.add('trigger'); K[k + 'f'] = fill; fill.dataset.y = y + 40;
    }
    // Botões de ombro: faixa que acompanha a borda de cima, atrás do corpo (só a parte de fora aparece)
    for (const [k, mirror] of [['b4', false], ['b5', true]]) {
      const G = sv('g', mirror ? { transform: 'matrix(-1 0 0 1 1000 0)' } : {}, g);
      sv('path', { class: 'sch-bump-o', d: L.bump }, G);
      const e = sv('path', { class: 'sch-bump', 'data-k': k, d: L.bump }, G); K[k] = e;
    }
    sv('path', { class: 'sch-body', d: L.body }, g);
    if (L.touch) { const [x, y, w, h] = L.touch; sv('rect', { class: 'sch-part', x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 14 }, g); }
    // Sticks: área de curso, eixos, capa que acompanha o stick e vetor da direção
    for (const [s, p, click] of [['s0', L.ls, 'b10'], ['s2', L.rs, 'b11']]) {
      const [x, y] = p;
      sv('circle', { class: 'sch-well', cx: x, cy: y, r: 46 }, g);
      sv('path', { class: 'sch-axis', d: `M${x - 46} ${y}H${x + 46}M${x} ${y - 46}V${y + 46}` }, g);
      const vec = sv('line', { class: 'sch-vec', x1: x, y1: y, x2: x, y2: y }, g);
      const cap = sv('g', { class: 'sch-cap' }, g);
      const c = key(click, 'circle', { cx: x, cy: y, r: 24 }, cap);
      sv('circle', { class: 'sch-part', cx: x, cy: y, r: 13 }, cap);
      K[s] = { cap, vec, x, y, c };
    }
    // D-pad: quatro braços que acendem + contorno único da cruz
    const [dx, dy] = L.dpad;
    for (const [k, x, y, w, h] of [['b12', -13, -41, 26, 30], ['b13', -13, 11, 26, 30], ['b14', -41, -13, 30, 26], ['b15', 11, -13, 30, 26]]) {
      const e = sv('rect', { class: 'sch-arm', 'data-k': k, x: dx + x, y: dy + y, width: w, height: h }, g); K[k] = e;
    }
    sv('path', { class: 'sch-outline', d: `M${dx - 13} ${dy - 41}H${dx + 13}V${dy - 13}H${dx + 41}V${dy + 13}H${dx + 13}V${dy + 41}H${dx - 13}V${dy + 13}H${dx - 41}V${dy - 13}H${dx - 13}Z` }, g);
    // Botões de face
    for (const [i, ox, oy] of FACE) { key('b' + i, 'circle', { cx: L.face[0] + ox, cy: L.face[1] + oy, r: 19 }); K['g' + i] = glyph(glyphs[i], L.face[0] + ox, L.face[1] + oy, g); }
    // Centro
    key('b8', 'rect', { x: L.back[0] - 13, y: L.back[1] - 7, width: 26, height: 14, rx: 7 });
    key('b9', 'rect', { x: L.start[0] - 13, y: L.start[1] - 7, width: 26, height: 14, rx: 7 });
    key('b16', 'circle', { cx: L.guide[0], cy: L.guide[1], r: 16 });
    sv('circle', { class: 'sch-part', cx: L.guide[0], cy: L.guide[1], r: 7 }, g);

    // Legendas com linhas de chamada horizontais
    for (const [id, a] of Object.entries(L.anchors)) {
      const s = SLOTS[id], ax = a[0] + OX, ay = a[1] + OY, left = s.side === 'l';
      const line = sv('line', { x1: left ? COL_L + 8 : COL_R - 8, y1: ay, x2: ax, y2: ay }, leaders);
      const dot = sv('circle', { cx: ax, cy: ay, r: 2.5 }, leaders);
      const info = labelFor(id);
      const lab = el('div', 'lbl ' + s.side);
      lab.style.top = `${(ay - FULL[1]) / FULL[3] * 100}%`;
      lab.style[left ? 'right' : 'left'] = left ? `${(W - COL_L) / W * 100}%` : `${COL_R / W * 100}%`;
      const ctl = el('span', 'ctl', info.ctl), fn = el('span', 'fn', info.fn);
      const row = el('span', 'row'); if (left) row.append(fn, ctl); else row.append(ctl, fn);
      lab.append(row); if (info.sub) lab.append(el('span', 'sub', info.sub));
      labelsEl.append(lab);
      LB[id] = { lab, line, dot, keys: s.keys, sub: s.sub };
    }
    setCompact(compact, true);
  }

  function setCompact(c, force) {
    if (c === compact && !force) return; compact = c;
    const vb = c ? CROP : FULL;
    svg.setAttribute('viewBox', vb.join(' ')); box.style.setProperty('--ar', String(vb[2] / vb[3]));
    box.classList.toggle('compact', c);
  }

  const set = (e, attr, v) => { if (e.getAttribute(attr) !== String(v)) e.setAttribute(attr, v); };
  function update(vp, cues) {
    const b = vp ? vp.b : null, a = vp ? vp.a : null;
    for (let i = 0; i <= 16; i++) {
      const e = K['b' + i]; if (!e) continue;
      const v = b ? b[i] : 0, on = v > .5, key = 'b' + i;
      if (last[key] !== on) { e.classList.toggle('on', on); if (K['g' + i]) K['g' + i].classList.toggle('on', on); last[key] = on; }
      const cue = cues.has(key); if (last['c' + key] !== cue) { e.classList.toggle('cue', cue); last['c' + key] = cue; }
    }
    for (const k of ['b6', 'b7']) {
      const v = b ? Math.max(0, Math.min(1, b[+k.slice(1)])) : 0, f = K[k + 'f'], q = Math.round(v * 40 * 2) / 2;
      if (last[k + 'f'] !== q) { set(f, 'height', q); set(f, 'y', +f.dataset.y - q); last[k + 'f'] = q; K[k].classList.toggle('active', q > 0); }
    }
    for (const [s, n] of [['s0', 0], ['s2', 2]]) {
      const S = K[s]; const x = a ? a[n] : 0, y = a ? a[n + 1] : 0;
      const ox = Math.round(x * 20 * 2) / 2, oy = Math.round(y * 20 * 2) / 2, k = ox + ',' + oy;
      if (last[s] !== k) {
        S.cap.setAttribute('transform', `translate(${ox} ${oy})`);
        set(S.vec, 'x2', S.x + ox * 1.9); set(S.vec, 'y2', S.y + oy * 1.9);
        S.vec.classList.toggle('on', Math.hypot(x, y) > .15); last[s] = k;
      }
    }
    const active = k => { if (!vp) return false; if (k[0] === 's') { const n = +k.slice(1); return Math.hypot(a[n], a[n + 1]) > .3; } return b[+k.slice(1)] > .3; };
    for (const [id, o] of Object.entries(LB)) {
      const on = o.keys.some(active) || (o.sub && active(o.sub)), cue = o.keys.some(k => cues.has(k));
      const st = on ? 2 : cue ? 1 : 0;
      if (last['l' + id] !== st) { o.lab.classList.toggle('on', st === 2); o.lab.classList.toggle('cue', st === 1); o.line.classList.toggle('on', st > 0); o.dot.classList.toggle('on', st > 0); last['l' + id] = st; }
    }
  }

  return { build, update, setCompact, get layoutId() { return layoutId; }, get compact() { return compact; }, glyphText: g => GLYPH_TXT[g] || g };
}
