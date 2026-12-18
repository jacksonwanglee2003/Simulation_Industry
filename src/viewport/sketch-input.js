// Mouse input in the Part environment: picking an origin plane, and in a sketch the drawing tools
// (Line, Rectangle, Circle, Arc, Slot, Point), Trim, Smart Dimension and Select (with drag).
// Drawing infers relations the way SolidWorks does: a click on a point makes it Coincident, a click on a
// curve puts the point on it, and a line close to level or upright becomes Horizontal or Vertical.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $, V3, nf } from '../core/util.js';
import * as K from '../cad/sketch.js';
import { editing, pushPartUndo, persistPart, resolve, setDim, deleteSel } from '../document/part.js';
import { partHooks } from '../document/part-hooks.js';
import { toast } from '../ui/dialogs.js';
import { basis, dimText, ov, planeMeshes as allPlanes, pxAt, w3 } from './cad-view.js';
import { pickBody } from './body-view.js';
import { pickOnBody, pickWants, selectOnBody, sketchOnFace } from '../document/part-features.js';
import { controls } from './camera-controls.js';
import { ray, setRay } from './pointer.js';
import { canvas } from './scene.js';

// origin planes that are drawn (they are hidden while a feature's PropertyManager is open)
const planeMeshes = () => allPlanes().filter(m => m.parent && m.parent.visible);
const AX = 60; // length of the drawn sketch axes (mm), which can be picked as references
// Mouse position on the sketch plane, in sketch coordinates.
export function at2(e, plane) {
  setRay(e);
  const b = basis(plane), P = new THREE.Plane().setFromNormalAndCoplanarPoint(b.n, b.o), p = new V3();
  return ray.ray.intersectPlane(P, p) ? K.to2(plane, p.toArray()) : null;
}
const pxMM = (f, p) => pxAt(w3(f.plane, p));
function segDist(p, a, b) { const u = K.sub(b, a), t = Math.max(0, Math.min(1, K.dot(K.sub(p, a), u) / (K.dot(u, u) || 1))); return [K.dist(p, K.add(a, K.mul(u, t))), K.add(a, K.mul(u, t))]; }
// Closest curve point to p on entity e: [distance, point].
function curveDist(e, p) {
  if (e.t === 'line') return segDist(p, e.a, e.b);
  const v = K.sub(p, e.c), l = K.len(v) || 1e-9, q = K.add(e.c, K.mul(v, e.r / l));
  if (e.t === 'arc') { const t = K.norm(Math.atan2(v[1], v[0]) - e.a0); if (t > K.arcSpan(e)) return [Infinity, q]; }
  return [Math.abs(l - e.r), q];
}
function allPts(sk) {
  const out = [['O', [0, 0]]];
  for (const e of sk.ents) for (const r of K.ptsOf(e)) out.push([r, K.pt(sk, r)]);
  return out;
}
// What is under the mouse: a point (preferred), else a curve, else a sketch axis.
// skip: entity ids to leave out (the one being drawn).
export function hitAt(f, p, skip = []) {
  if (!p) return null;
  const sk = f.sk, px = pxMM(f, p), sk2 = new Set(skip);
  let best = null;
  for (const [r, q] of allPts(sk)) { if (sk2.has(K.owner(r))) continue; const d = K.dist(p, q); if (d < 9 * px && (!best || d < best.d)) best = { ref: r, k: 'pt', q, d }; }
  if (best) return best;
  for (const e of sk.ents) {
    if (e.t === 'point' || sk2.has(e.id)) continue;
    const [d, q] = curveDist(e, p); if (d < 6 * px && (!best || d < best.d)) best = { ref: e.id, k: e.t, q, d };
  }
  if (best) return best;
  if (Math.abs(p[1]) < 6 * px && p[0] > -2 * px && p[0] < AX) return { ref: 'H', k: 'line', q: [p[0], 0], d: Math.abs(p[1]) };
  if (Math.abs(p[0]) < 6 * px && p[1] > -2 * px && p[1] < AX) return { ref: 'V', k: 'line', q: [0, p[1]], d: Math.abs(p[0]) };
  return null;
}
// Where a click puts a new point, and the relation it implies ({ref} of a point or curve, or none).
function snapAt(f, e, skip) {
  const p = at2(e, f.plane); if (!p) return null;
  const h = hitAt(f, p, skip);
  if (h && h.ref !== 'H' && h.ref !== 'V') return { p: h.q, ref: h.ref };
  if (h) return { p: h.q, ref: h.ref };
  if (S.set.snap && !e.shiftKey) { const g = pxMM(f, p) > 0.5 ? 1 : 0.1; return { p: [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g] }; }
  return { p };
}
// Relations a new point takes from where it was clicked.
function autoFor(sk, ref, s) {
  if (!s || !s.ref) return [];
  if (K.isPt(s.ref)) return [['coincident', [ref, s.ref]]];
  return [['coincident', [ref, s.ref]]];
}
const near = a => Math.abs(Math.sin(a)) < Math.sin(3 * Math.PI / 180);
// Adds geometry made by fn(sk) plus inferred relations; drops any inferred relation that would over-define.
function create(fn) {
  const f = editing(); if (!f) return;
  pushPartUndo();
  const autos = [];
  const res = fn(f.sk, (t, r) => autos.push(K.constrain(f.sk, t, r)));
  let st = resolve();
  for (let i = 0; i < 6 && st && st.state === 'over'; i++) {
    const bad = new Set([...st.conflict, ...st.redundant]), drop = autos.filter(k => bad.has(k.id));
    if (!drop.length) break;
    f.sk.cons = f.sk.cons.filter(k => !drop.includes(k)); st = resolve();
  }
  persistPart(); partHooks.redraw();
  return res;
}

// ---------- tools ----------
export const TOOLS = ['select', 'line', 'rect', 'circle', 'arc', 'slot', 'point', 'trim', 'dim'];
export function setTool(t) {
  const P = S.pe; if (!P) return;
  P.tool = t; P.pend = null; P.preview = null;
  if (t !== 'select') P.sel = P.sel.filter(r => t === 'dim' ? false : r);
  canvas.classList.toggle('cross', t !== 'select');
  partHooks.redraw();
}
export function cancelPend() { const P = S.pe; if (!P) return false; const had = !!P.pend; P.pend = null; P.preview = null; if (had) partHooks.redraw(); return had; }

function clickTool(f, e) {
  const P = S.pe, t = P.tool, cons = P.cons ? 1 : 0;
  if (t === 'point') { const s = snapAt(f, e); if (!s) return; create((sk, auto) => { const q = K.addPoint(sk, s.p, cons); autoFor(sk, q.id + '.p', s).forEach(([a, r]) => auto(a, r)); }); return; }
  if (t === 'trim') {
    const p = at2(e, f.plane), h = hitAt(f, p);
    if (!h || h.k === 'pt' || h.ref === 'H' || h.ref === 'V') return toast('Click the piece of a line, circle or arc to trim');
    pushPartUndo(); K.trim(f.sk, h.ref, h.q); resolve(); persistPart(); partHooks.redraw(); return;
  }
  if (t === 'dim') return dimClick(f, e);
  const s = snapAt(f, e, P.pend ? P.pend.skip : []); if (!s) return;
  if (!P.pend) { P.pend = { pts: [s], skip: [] }; partHooks.redraw(); return; }
  const A = P.pend.pts;
  if (t === 'line') {
    const a = A[0], dir = K.sub(s.p, a.p), lenOk = K.len(dir) > 1e-6; if (!lenOk) return;
    let b = s.p, hv = null;
    if (!s.ref) { const ang = Math.atan2(dir[1], dir[0]); if (near(ang)) { b = [s.p[0], a.p[1]]; hv = 'horizontal'; } else if (near(ang - Math.PI / 2)) { b = [a.p[0], s.p[1]]; hv = 'vertical'; } }
    const L = create((sk, auto) => {
      const L = K.addLine(sk, a.p, b, cons);
      if (P.pend.prev) auto('coincident', [L.id + '.a', P.pend.prev]); else autoFor(sk, L.id + '.a', a).forEach(([x, r]) => auto(x, r));
      autoFor(sk, L.id + '.b', s).forEach(([x, r]) => auto(x, r));
      if (hv) auto(hv, [L.id]);
      return L;
    });
    // keep drawing from the new end, as SolidWorks' Line does, until Esc, a double-click or a closed loop
    if (s.ref && K.isPt(s.ref)) { P.pend = null; partHooks.redraw(); return; }
    P.pend = { pts: [{ p: L.b }], prev: L.id + '.b', skip: [] };
    partHooks.redraw(); return;
  }
  if (t === 'rect') {
    const a = A[0]; if (Math.abs(s.p[0] - a.p[0]) < 1e-6 || Math.abs(s.p[1] - a.p[1]) < 1e-6) return;
    create((sk, auto) => { const L = K.addRect(sk, a.p, s.p, cons); autoFor(sk, L[0].id + '.a', a).forEach(([x, r]) => auto(x, r)); autoFor(sk, L[2].id + '.a', s).forEach(([x, r]) => auto(x, r)); });
    P.pend = null; partHooks.redraw(); return;
  }
  if (t === 'circle') {
    const c = A[0], r = K.dist(c.p, s.p); if (r < 1e-6) return;
    create((sk, auto) => { const C = K.addCircle(sk, c.p, r, cons); autoFor(sk, C.id + '.c', c).forEach(([x, q]) => auto(x, q)); if (s.ref && !K.isPt(s.ref)) {/* the rim click only sets the size */ } });
    P.pend = null; partHooks.redraw(); return;
  }
  if (t === 'arc' || t === 'slot') {
    if (A.length < 2) { if (K.dist(A[0].p, s.p) < 1e-6) return; A.push(s); partHooks.redraw(); return; }
    const [p0, p1] = A;
    if (t === 'arc') {
      const k = K.circle3(p0.p, p1.p, s.p); if (!k) return toast('Move the third point off the line between the ends');
      create((sk, auto) => {
        const Ar = K.arc3(sk, p0.p, p1.p, s.p, cons);
        const sIs0 = K.dist(K.pt(sk, Ar.id + '.s'), p0.p) < 1e-6;
        autoFor(sk, Ar.id + (sIs0 ? '.s' : '.e'), p0).forEach(([x, r]) => auto(x, r));
        autoFor(sk, Ar.id + (sIs0 ? '.e' : '.s'), p1).forEach(([x, r]) => auto(x, r));
      });
    } else {
      create((sk, auto) => { const G = K.addSlot(sk, p0.p, p1.p, s.p, cons); if (!G) return; autoFor(sk, G[0].id + '.c', p0).forEach(([x, r]) => auto(x, r)); autoFor(sk, G[1].id + '.c', p1).forEach(([x, r]) => auto(x, r)); });
    }
    P.pend = null; partHooks.redraw(); return;
  }
}
// Preview of the tool in progress, as polylines in sketch coordinates.
function preview(f, e) {
  const P = S.pe; if (!P.pend || !P.pend.pts) { if (P.preview) { P.preview = null; return true; } return false; }
  const s = snapAt(f, e, P.pend.skip); if (!s) return false;
  const A = P.pend.pts, t = P.tool, out = [];
  const circ = (c, r, a0 = 0, sp = K.TAU) => { const o = []; for (let i = 0; i <= 64; i++) o.push(K.polar(c, r, a0 + sp * i / 64)); return o; };
  if (t === 'line') out.push([A[0].p, s.p]);
  else if (t === 'rect') { const a = A[0].p, b = s.p; out.push([a, [b[0], a[1]], b, [a[0], b[1]], a]); }
  else if (t === 'circle') out.push(circ(A[0].p, K.dist(A[0].p, s.p)));
  else if (t === 'arc') { if (A.length === 1) out.push([A[0].p, s.p]); else { const k = K.circle3(A[0].p, A[1].p, s.p); if (k) { const sk = K.newSketch(), a = K.arc3(sk, A[0].p, A[1].p, s.p); out.push(circ(a.c, a.r, a.a0, K.arcSpan(a))); } } }
  else if (t === 'slot') { if (A.length === 1) out.push([A[0].p, s.p]); else { const sk = K.newSketch(), G = K.addSlot(sk, A[0].p, A[1].p, s.p); if (G) for (const g of G.slice(0, 4)) out.push(g.t === 'line' ? [g.a, g.b] : circ(g.c, g.r, g.a0, K.arcSpan(g))); } }
  P.preview = out; return true;
}

// ---------- smart dimension ----------
function dimClick(f, e) {
  const P = S.pe, p = at2(e, f.plane), h = hitAt(f, p);
  if (!P.pend) P.pend = { refs: [] };
  const refs = P.pend.refs;
  if (h) {
    // a click on a circle or arc next to another pick measures to its center
    const ref = (h.k === 'circle' || h.k === 'arc') && refs.length ? h.ref + '.c' : h.ref;
    if (refs.length >= 2 || refs.includes(ref)) refs.length = 0;
    refs.push(ref); P.sel = [...refs]; partHooks.redraw(); return;
  }
  if (!refs.length) return;
  const d = dimFor(f.sk, refs, p);
  if (!d) { toast('Pick a line, circle or arc, or two items to dimension between'); P.pend = null; P.sel = []; partHooks.redraw(); return; }
  const k = placeDim(f, d.t, d.r, p);
  P.pend = null; P.sel = [];
  partHooks.redraw();
  if (k) editDim(k.id);
}
// Dimension type for picked refs, from where the label is put (as SolidWorks does for two points).
export function dimFor(sk, refs, o) {
  const r = refs.map(x => { const k = K.kind(sk, x); return k; });
  const cen = x => (K.kind(sk, x) === 'circle' || K.kind(sk, x) === 'arc') ? x + '.c' : x;
  if (refs.length === 1) {
    if (r[0] === 'circle') return { t: 'diameter', r: refs };
    if (r[0] === 'arc') return { t: 'radius', r: refs };
    if (r[0] === 'line' && refs[0] !== 'H' && refs[0] !== 'V') { const e = K.ent(sk, refs[0]); return { t: hvZone(e.a, e.b, o, true), r: refs }; }
    return null;
  }
  let [a, b] = refs.map(cen); const ka = K.kind(sk, a), kb = K.kind(sk, b);
  if (ka === 'pt' && kb === 'pt') return { t: hvZone(K.pt(sk, a), K.pt(sk, b), o), r: [a, b] };
  if (ka === 'pt' && kb === 'line') return { t: 'distance', r: [a, b] };
  if (ka === 'line' && kb === 'pt') return { t: 'distance', r: [b, a] };
  if (ka === 'line' && kb === 'line') return { t: K.applicable(sk, [a, b]).includes('distance') ? 'distance' : 'angle', r: [a, b] };
  return null;
}
// dx above or below the two points, dy beside them, aligned anywhere else.
function hvZone(p, q, o, line) {
  if (line && (Math.abs(p[0] - q[0]) < 1e-9 || Math.abs(p[1] - q[1]) < 1e-9)) return 'distance';
  const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
  const inX = o[0] > x0 && o[0] < x1, inY = o[1] > y0 && o[1] < y1;
  if (inX && !inY) return 'dx';
  if (inY && !inX) return 'dy';
  return 'distance';
}
// Adds a dimension; one that would over-define the sketch is taken back.
function placeDim(f, t, r, o) {
  pushPartUndo();
  const k = K.constrain(f.sk, t, r, null, o);
  const st = resolve();
  if (st && st.state === 'over' && (st.conflict.includes(k.id) || st.redundant.includes(k.id))) {
    f.sk.cons = f.sk.cons.filter(x => x !== k); S.pe.undo.pop(); resolve(); partHooks.redraw();
    toast('That dimension would over-define the sketch');
    return null;
  }
  persistPart();
  return k;
}
// Inline box to type a dimension's value.
export function editDim(cid) {
  const f = editing(); if (!f) return;
  const k = f.sk.cons.find(x => x.id === cid); if (!k) return;
  const lab = ov.querySelector(`.dim[data-k="${cid}"]`);
  const box = document.createElement('input');
  box.className = 'dimed'; box.type = 'text'; box.inputMode = 'decimal';
  box.value = String(Math.round(Math.abs(k.v) * 1000) / 1000);
  box.style.transform = lab ? lab.style.transform : 'translate(50%,50%)';
  ov.append(box); box.focus(); box.select();
  let done = false;
  const finish = ok => {
    if (done) return; done = true;
    const raw = box.value.trim().replace(',', '.'); box.remove();
    if (!ok) return;
    let v = parseFloat(raw); if (!Number.isFinite(v)) return toast('Type a number');
    if (k.t === 'dx' || k.t === 'dy' || k.t === 'angle') v = Math.sign(k.v || 1) * Math.abs(v);
    setDim(cid, v);
  };
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  box.addEventListener('blur', () => finish(true));
}

// ---------- select and drag ----------
let drag = null;
function selClick(f, e, h) {
  const P = S.pe, add = e.ctrlKey || e.metaKey || e.shiftKey;
  if (!h) { if (!add) P.sel = []; partHooks.redraw(); return; }
  if (add) P.sel = P.sel.includes(h.ref) ? P.sel.filter(r => r !== h.ref) : [...P.sel, h.ref];
  else if (!P.sel.includes(h.ref)) P.sel = [h.ref];
  partHooks.redraw();
}
function dragPulls(f, d, p) {
  const sk = f.sk, out = [], dv = K.sub(p, d.p0);
  if (d.k === 'pt') { out.push({ t: 'tx', r: [d.ref], v: d.q0[0] + dv[0] }, { t: 'ty', r: [d.ref], v: d.q0[1] + dv[1] }); return out; }
  const e = K.ent(sk, d.ref);
  if (e.t === 'line') for (const [r, q] of [[e.id + '.a', d.a0], [e.id + '.b', d.b0]]) out.push({ t: 'tx', r: [r], v: q[0] + dv[0] }, { t: 'ty', r: [r], v: q[1] + dv[1] });
  else out.push({ t: 'tr', r: [e.id], v: Math.max(K.dist(p, e.c), 1e-3) });
  return out;
}

// ---------- events ----------
function onDown(e) {
  if (S.mode !== 'part' || e.button !== 0) return;
  const f = editing(), P = S.pe;
  if (!f) {
    const add = e.ctrlKey || e.metaKey || e.shiftKey;
    // a face or edge of the body: for the open feature's active selection box, or to select it
    if (P.dlg && P.dlg.pick) { const b = pickBody(e, pickWants(P.dlg.pick)); P.down = { x: e.clientX, y: e.clientY, pick: b, empty: !b }; return; }
    const b = pickBody(e);
    if (b && !P.dlg) { P.down = { x: e.clientX, y: e.clientY, sel: b, add }; return; }
    // else an origin plane to sketch on
    setRay(e);
    const h = ray.intersectObjects(planeMeshes(), false)[0];
    if (h) { P.plane = h.object.userData.plane; P.planeFace = null; P.bsel = []; P.down = { x: e.clientX, y: e.clientY }; partHooks.redraw(); }
    else P.down = { x: e.clientX, y: e.clientY, empty: 1 };
    return;
  }
  if (P.tool === 'select') {
    const p = at2(e, f.plane), h = hitAt(f, p);
    if (!h || h.ref === 'H' || h.ref === 'V') { P.down = { x: e.clientX, y: e.clientY, empty: 1, add: e.ctrlKey || e.metaKey || e.shiftKey }; return; }
    e.stopImmediatePropagation(); controls.enabled = false;
    selClick(f, e, h);
    const ent = h.k === 'pt' ? null : K.ent(f.sk, h.ref);
    if (h.ref === 'O') return;
    drag = { f, ref: h.ref, k: h.k === 'pt' ? 'pt' : 'ent', p0: p, q0: h.k === 'pt' ? [...K.pt(f.sk, h.ref)] : null, a0: ent && ent.a ? [...ent.a] : null, b0: ent && ent.b ? [...ent.b] : null, moved: false, x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
    return;
  }
  e.stopImmediatePropagation(); controls.enabled = false;
  P.down = { x: e.clientX, y: e.clientY, tool: 1 };
}
let hovT = 0;
function onMove(e) {
  if (S.mode !== 'part') return;
  const f = editing(), P = S.pe;
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return;
    if (!drag.moved) { drag.moved = true; pushPartUndo(); }
    const p = at2(e, f.plane); if (!p) return;
    resolve(dragPulls(f, drag, p)); partHooks.redraw(true);
    return;
  }
  if (e.buttons) return;
  const now = performance.now(); if (now - hovT < 30) return; hovT = now;
  if (!f) {
    if (!P.dlg || P.dlg.pick) {
      const b = pickBody(e, P.dlg ? pickWants(P.dlg.pick) : undefined), hv = b ? { kind: b.kind, i: b.i } : null;
      if (JSON.stringify(hv) !== JSON.stringify(P.bhov || null)) { P.bhov = hv; partHooks.redraw(true); }
      if (b) { if (P.hoverPlane) { P.hoverPlane = null; partHooks.redraw(true); } return; }
    }
    setRay(e); const h = ray.intersectObjects(planeMeshes(), false)[0], k = h ? h.object.userData.plane : null;
    if (k !== P.hoverPlane) { P.hoverPlane = k; partHooks.redraw(); }
    return;
  }
  const p = at2(e, f.plane);
  if (p) $('#co').textContent = `X ${nf(p[0], 2)}  Y ${nf(p[1], 2)} mm`;
  let changed = preview(f, e);
  const h = p ? hitAt(f, p, P.pend && P.pend.skip ? P.pend.skip : []) : null, ref = h ? h.ref : null;
  if (ref !== P.hover) { P.hover = ref; changed = true; }
  if (changed) partHooks.redraw(true);
}
function onUp(e) {
  if (S.mode !== 'part') return;
  const f = editing(), P = S.pe;
  if (drag) {
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) { }
    const moved = drag.moved; drag = null; controls.enabled = true;
    if (moved) { resolve(); persistPart(); partHooks.redraw(); }
    return;
  }
  const d = P && P.down; if (P) P.down = null;
  if (!d || e.button !== 0) return;
  controls.enabled = true;
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return; // the view was turned
  if (!f) {
    if (d.pick) { pickOnBody(d.pick); return; }
    if (d.sel) { selectOnBody(d.sel, d.add); return; }
    if (d.empty && !P.dlg) { if (P.bsel && P.bsel.length) selectOnBody(null); else if (P.plane) { P.plane = null; P.planeFace = null; partHooks.redraw(); } }
    return;
  }
  if (P.tool === 'select') { if (d.empty) selClick(f, { ctrlKey: d.add }, null); return; }
  clickTool(f, e);
}
// Right-click in a sketch ends the tool in progress (Esc does the same).
export function sketchRightClick() { if (S.pe && S.pe.pend) { cancelPend(); return true; } return false; }

export function init() {
  partHooks.rightClick = sketchRightClick;
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove, { capture: true });
  canvas.addEventListener('pointerup', onUp, { capture: true });
  canvas.addEventListener('dblclick', e => {
    if (S.mode !== 'part' || !S.pe) return;
    if (S.pe.fi < 0) {
      if (S.pe.dlg) return;
      const b = pickBody(e, { face: true, edge: false });
      if (b) { sketchOnFace(b); return; }
      setRay(e); const h = ray.intersectObjects(planeMeshes(), false)[0]; if (h) partHooks.sketchOn(h.object.userData.plane); return;
    }
    if (S.pe.tool === 'line' && S.pe.pend) { e.preventDefault(); cancelPend(); }
  });
  // labels of dimensions and relations
  ov.addEventListener('pointerdown', e => {
    const el = e.target.closest('.dim,.rel'); if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const P = S.pe, id = el.dataset.k, add = e.ctrlKey || e.metaKey || e.shiftKey;
    P.sel = add ? (P.sel.includes(id) ? P.sel.filter(r => r !== id) : [...P.sel, id]) : [id];
    partHooks.redraw();
  });
  ov.addEventListener('dblclick', e => { const el = e.target.closest('.dim'); if (el) { e.preventDefault(); editDim(el.dataset.k); } });
}
export { deleteSel };
