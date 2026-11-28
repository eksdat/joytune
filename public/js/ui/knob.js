// Botão giratório acessível (role="slider"): arrastar na vertical, roda do mouse, setas, Home/End, duplo clique volta ao padrão.
import { el, sv, clamp } from '../util.js';

const A0 = -135, A1 = 135, R = 8.5;
const pt = deg => { const r = (deg - 90) * Math.PI / 180; return [12 + R * Math.cos(r), 12 + R * Math.sin(r)]; };
const arc = (a, b) => { const [x0, y0] = pt(a), [x1, y1] = pt(b); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };

export function knob({ label, title, value, def = value, onInput }) {
  const wrap = el('div', 'knob-w');
  const k = el('div', 'knob');
  Object.assign(k, { tabIndex: 0, title: title || label });
  k.setAttribute('role', 'slider'); k.setAttribute('aria-label', title || label);
  k.setAttribute('aria-valuemin', '0'); k.setAttribute('aria-valuemax', '100');
  const s = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, k);
  sv('path', { class: 'k-track', d: arc(A0, A1) }, s);
  const val = sv('path', { class: 'k-val' }, s);
  const ptr = sv('line', { class: 'k-ptr', x1: 12, y1: 12 }, s);
  wrap.append(k, el('span', 'knob-l', label));
  let v = value;
  const draw = () => {
    const ang = A0 + (A1 - A0) * v / 100, [x, y] = pt(ang);
    val.setAttribute('d', v > 0.5 ? arc(A0, ang) : ''); ptr.setAttribute('x2', x.toFixed(2)); ptr.setAttribute('y2', y.toFixed(2));
    k.setAttribute('aria-valuenow', String(Math.round(v))); k.setAttribute('aria-valuetext', `${Math.round(v)}%`);
  };
  const setV = (n, emit = true) => { n = clamp(Math.round(n), 0, 100); if (n === v) return; v = n; draw(); if (emit) onInput(v); };
  let drag = null;
  k.addEventListener('pointerdown', e => { drag = { y: e.clientY, v }; k.setPointerCapture(e.pointerId); k.classList.add('drag'); e.preventDefault(); });
  k.addEventListener('pointermove', e => { if (drag) setV(drag.v + (drag.y - e.clientY) * (e.shiftKey ? .25 : .8)); });
  const end = () => { drag = null; k.classList.remove('drag'); };
  k.addEventListener('pointerup', end); k.addEventListener('pointercancel', end);
  k.addEventListener('wheel', e => { e.preventDefault(); setV(v - Math.sign(e.deltaY) * 4); }, { passive: false });
  k.addEventListener('dblclick', () => setV(def));
  k.addEventListener('keydown', e => {
    const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5, PageUp: 20, PageDown: -20 }[e.key];
    if (step) { setV(v + step); e.preventDefault(); } else if (e.key === 'Home') { setV(0); e.preventDefault(); } else if (e.key === 'End') { setV(100); e.preventDefault(); }
  });
  draw();
  wrap.set = n => setV(n, false);
  return wrap;
}
