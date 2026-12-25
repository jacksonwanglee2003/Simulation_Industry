// Mouse input in the Part environment: picking an origin plane, and in a sketch the drawing tools
// (Line, Rectangle, Circle, Arc, Slot, Point), Trim, Convert Entities, Smart Dimension and Select (with drag).
// Drawing infers relations the way SolidWorks does (see sketch-infer.js): the pointer snaps to end points,
// centers, midpoints, quadrants, intersections, curves and dotted inference lines, then to the solid body's
// vertices and the edges in the sketch plane, shows what it snapped to beside the cursor (a model edge it
// snaps to lights up), and the click adds the matching relations.
import * as THREE from 'three';
import { S, agent, holdUndo } from '../core/state.js';
import { $, V3, nf } from '../core/util.js';
import * as K from '../cad/sketch.js';
import { editing, pushPartUndo, persistPart, resolve, setDim, deleteSel } from '../document/part.js';
import { partHooks } from '../document/part-hooks.js';
import { toast } from '../ui/dialogs.js';
import { agentWorking, held } from '../ui/agent-hold.js';
import { ic } from '../ui/icons.js';
import { basis, dimText, ov, planeMeshes as allPlanes, pxAt, w3 } from './cad-view.js';
import { pickBody } from './body-view.js';
import { pickOnBody, pickWants, selectOnBody, sketchOnFace } from '../document/part-features.js';
import { controls } from './camera-controls.js';
import { ray, setRay } from './pointer.js';
import { canvas } from './scene.js';
import { AX, curveDist, infer, lineDir, startEnt } from './sketch-infer.js';
import { addSpecs, bodyData, convertSpecs, faceEdges, modelSnaps } from './sketch-model.js';

// origin planes that are drawn (they are hidden while a feature's PropertyManager is open)
const planeMeshes = () => allPlanes().filter(m => m.parent && m.parent.visible);
// Mouse position on the sketch plane, in sketch coordinates.
export function at2(e, plane) {
  setRay(e);
  const b = basis(plane), P = new THREE.Plane().setFromNormalAndCoplanarPoint(b.n, b.o), p = new V3();
  return ray.ray.intersectPlane(P, p) ? K.to2(plane, p.toArray()) : null;
}
const pxMM = (f, p) => pxAt(w3(f.plane, p));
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
// Where a click puts a new point and the relations it implies (see infer() in sketch-infer.js).
// Shift turns off the dotted inference lines and the grid; points and curves still snap.
function snapAt(f, e, skip) {
  const p = at2(e, f.plane); if (!p) return null;
  const px = pxMM(f, p), P = S.pe, from = P && P.pend && P.pend.pts ? P.pend.pts.map(x => x.p) : [];
  return infer(f.sk, p, px, { skip, from, grid: S.set.snap ? (px > 0.5 ? 1 : 0.1) : 0, free: !!e.shiftKey, ext: modelSnaps(f.plane) });
}
// Relations a new point (ref) takes from the snap s it was clicked at.
function autoFor(sk, ref, s) {
  return s && s.rels ? s.rels.map(([t, r]) => [t, r.map(x => x === '$' ? ref : x)]) : [];
}
// The line or arc a new line starts on, for perpendicular and tangent inference.
function lineFrom(sk, P, a) { return startEnt(sk, P.pend && P.pend.prev ? P.pend.prev : a.ref); }
// Adds geometry made by fn(sk) plus inferred relations; drops any inferred relation that would over-define.
function create(fn) {
  const f = editing(); if (!f) return;
  pushPartUndo();
  const autos = [];
  const res = fn(f.sk, (t, r) => { const k = K.constrain(f.sk, t, r); if (k) autos.push(k); });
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
export const TOOLS = ['select', 'line', 'rect', 'circle', 'arc', 'slot', 'point', 'trim', 'convert', 'dim'];
export function setTool(t) {
  const P = S.pe; if (!P) return;
  P.tool = t; P.pend = null; P.preview = null; P.infer = null; P.dimPrev = null; P.bhov = null;
  if (t !== 'select') P.sel = P.sel.filter(r => t === 'dim' ? false : r);
  canvas.classList.toggle('cross', t !== 'select');
  partHooks.redraw();
}
export function cancelPend() { const P = S.pe; if (!P) return false; const had = !!P.pend; P.pend = null; P.preview = null; P.dimPrev = null; if (had) partHooks.redraw(); return had; }

function clickTool(f, e) {
  const P = S.pe, t = P.tool, cons = P.cons ? 1 : 0;
  if (t === 'point') { const s = snapAt(f, e); if (!s) return; create((sk, auto) => { const q = K.addPoint(sk, s.p, cons); autoFor(sk, q.id + '.p', s).forEach(([a, r]) => auto(a, r)); }); return; }
  if (t === 'trim') {
    const p = at2(e, f.plane), h = hitAt(f, p);
    if (!h || h.k === 'pt' || h.ref === 'H' || h.ref === 'V') return toast('Click the piece of a line, circle or arc to trim');
    pushPartUndo(); K.trim(f.sk, h.ref, h.q); resolve(); persistPart(); partHooks.redraw(); return;
  }
  if (t === 'dim') return dimClick(f, e);
  if (t === 'convert') {
    const b = pickBody(e);
    if (!b) return toast('Click an edge or a face of the body to convert it into the sketch');
    convertPicks([b]); return;
  }
  const s = snapAt(f, e, P.pend ? P.pend.skip : []); if (!s) return;
  if (!P.pend) { P.pend = { pts: [s], skip: [] }; partHooks.redraw(); return; }
  const A = P.pend.pts;
  if (t === 'line') {
    const a = A[0], dir = K.sub(s.p, a.p), lenOk = K.len(dir) > 1e-6; if (!lenOk) return;
    const dl = s.lock ? { b: s.p, rel: null } : lineDir(a.p, s.p, lineFrom(f.sk, P, a));
    const b = dl.b; if (K.dist(a.p, b) < 1e-6) return;
    const L = create((sk, auto) => {
      const L = K.addLine(sk, a.p, b, cons);
      if (P.pend.prev) auto('coincident', [L.id + '.a', P.pend.prev]); else autoFor(sk, L.id + '.a', a).forEach(([x, r]) => auto(x, r));
      autoFor(sk, L.id + '.b', s).forEach(([x, r]) => auto(x, r));
      if (dl.rel) auto(dl.rel[0], dl.rel[1].map(x => x === '$L' ? L.id : x));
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
// While the pointer moves: what it snaps to (P.infer, drawn as a marker, dotted inference lines and a
// glyph by the cursor), the tool in progress (P.preview, polylines in sketch coordinates) and, for Smart
// Dimension, the dimension that a click would place (P.dimPrev). Returns true when any of them changed.
export const DRAW_TOOLS = new Set(['line', 'rect', 'circle', 'arc', 'slot', 'point']);
let lastHover = '';
function hover(f, e) {
  const P = S.pe;
  P.infer = null; P.preview = null; P.dimPrev = null; P.bhov = null;
  if (DRAW_TOOLS.has(P.tool)) {
    const s = snapAt(f, e, P.pend && P.pend.skip ? P.pend.skip : []);
    if (s) { P.infer = { p: s.p, kind: s.kind, guides: s.guides, rel: null }; if (P.pend && P.pend.pts) preview(f, s); if (s.edge != null) P.bhov = { kind: 'edge', i: s.edge }; }
  } else if (P.tool === 'dim') dimHover(f, e);
  else if (P.tool === 'convert') { const b = pickBody(e); if (b) P.bhov = { kind: b.kind, i: b.i }; }
  const key = JSON.stringify([P.infer, P.preview, P.dimPrev, P.bhov]);
  if (key === lastHover) return false;
  lastHover = key; return true;
}
function preview(f, s) {
  const P = S.pe, A = P.pend.pts, t = P.tool, out = [];
  const circ = (c, r, a0 = 0, sp = K.TAU) => { const o = []; for (let i = 0; i <= 64; i++) o.push(K.polar(c, r, a0 + sp * i / 64)); return o; };
  if (t === 'line') {
    const dl = s.lock ? { b: s.p, rel: null } : lineDir(A[0].p, s.p, lineFrom(f.sk, P, A[0]));
    out.push([A[0].p, dl.b]);
    if (dl.rel) { P.infer.rel = dl.rel[0]; P.infer.p = dl.b; P.infer.guides = []; }
  }
  else if (t === 'rect') { const a = A[0].p, b = s.p; out.push([a, [b[0], a[1]], b, [a[0], b[1]], a]); }
  else if (t === 'circle') out.push(circ(A[0].p, K.dist(A[0].p, s.p)));
  else if (t === 'arc') { if (A.length === 1) out.push([A[0].p, s.p]); else { const k = K.circle3(A[0].p, A[1].p, s.p); if (k) { const sk = K.newSketch(), a = K.arc3(sk, A[0].p, A[1].p, s.p); out.push(circ(a.c, a.r, a.a0, K.arcSpan(a))); } } }
  else if (t === 'slot') { if (A.length === 1) out.push([A[0].p, s.p]); else { const sk = K.newSketch(), G = K.addSlot(sk, A[0].p, A[1].p, s.p); if (G) for (const g of G.slice(0, 4)) out.push(g.t === 'line' ? [g.a, g.b] : circ(g.c, g.r, g.a0, K.arcSpan(g))); } }
  P.preview = out;
}

// ---------- convert entities ----------
// Projects model edges, and the boundary edges of faces, into the open sketch as fixed lines, circles
// and arcs (SolidWorks' Convert Entities). picks: [{kind: 'edge'|'face', i}] on the body drawn now.
export function convertPicks(picks) {
  const f = editing(), d = bodyData(); if (!f || !d || !picks || !picks.length) return 0;
  const ids = [];
  for (const b of picks) for (const i of b.kind === 'face' ? faceEdges(d, b.i) : [b.i]) if (!ids.includes(i)) ids.push(i);
  const specs = convertSpecs(f.plane, ids, d);
  const probe = JSON.parse(JSON.stringify(f.sk)), n = addSpecs(probe, specs, 0).length;
  if (!n) { toast(specs.length ? 'That geometry is already in the sketch' : 'Nothing to convert: that edge is seen end-on from this sketch plane'); return 0; }
  pushPartUndo();
  addSpecs(f.sk, specs, S.pe.cons ? 1 : 0);
  resolve(); persistPart(); partHooks.redraw();
  toast(`Converted ${n} entit${n > 1 ? 'ies' : 'y'} into the sketch (fixed to the model)`);
  return n;
}

// ---------- smart dimension ----------
function dimClick(f, e) {
  const P = S.pe, p = at2(e, f.plane), h = hitAt(f, p);
  P.dimPrev = null;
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
// Smart Dimension under the pointer: a point lights up with its snap marker; with items picked and the
// pointer off them, the dimension follows the pointer (horizontal, vertical or aligned by where it is).
function dimHover(f, e) {
  const P = S.pe, p = at2(e, f.plane); if (!p) return;
  const h = hitAt(f, p);
  if (h && h.k === 'pt') P.infer = { p: h.q, kind: h.ref.endsWith('.c') ? 'cen' : 'end', guides: [], rel: null };
  const refs = P.pend && P.pend.refs; if (!refs || !refs.length || h) return;
  const d = dimFor(f.sk, refs, p); if (!d) return;
  const r = K.orderRefs(f.sk, d.t, d.r);
  try { P.dimPrev = { id: '~dim', t: d.t, r, v: Math.round(K.measure(f.sk, d.t, r) * 1000) / 1000, o: p }; if (d.t === 'angle' && K.angleSup(f.sk, r, p)) P.dimPrev.sup = 1; } catch (_) { P.dimPrev = null; }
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
// Reads what was typed in the Modify box: a number, or simple arithmetic such as 10+2.5 or (40-4)/2, with an
// optional unit (mm, cm, in for sizes, deg or ° for angles). Returns NaN for anything else. No eval.
export function parseValue(str, angle) {
  let t = String(str).trim().replace(/^=/, '').replace(/,/g, '.').toLowerCase(), mul = 1;
  const u = t.match(/(mm|cm|in|"|deg|°)$/);
  if (u) {
    t = t.slice(0, -u[1].length);
    if (!angle && u[1] === 'cm') mul = 10; else if (!angle && (u[1] === 'in' || u[1] === '"')) mul = 25.4;
    else if (angle !== (u[1] === 'deg' || u[1] === '°')) return NaN;
  }
  const tk = t.match(/\d*\.?\d+(?:e[+-]?\d+)?|[-+*/()]|\S/g) || []; let i = 0;
  const num = () => {
    const c = tk[i++];
    if (c === '-') return -num(); if (c === '+') return num();
    if (c === '(') { const v = sum(); if (tk[i++] !== ')') return NaN; return v; }
    return /^\d*\.?\d+(?:e[+-]?\d+)?$/.test(c || '') ? parseFloat(c) : NaN;
  };
  const prod = () => { let v = num(); while (tk[i] === '*' || tk[i] === '/') { const o = tk[i++], b = num(); v = o === '*' ? v * b : v / b; } return v; };
  const sum = () => { let v = prod(); while (tk[i] === '+' || tk[i] === '-') { const o = tk[i++], b = prod(); v = o === '+' ? v + b : v - b; } return v; };
  const v = sum();
  return i === tk.length && Number.isFinite(v) ? v * mul : NaN;
}
// The Modify box of Smart Dimension, as in SolidWorks: OK, Cancel, Rebuild (try the value and keep the box open),
// Reverse (flips a horizontal or vertical distance to the other side), the dimension's name (D1@Sketch1), and the
// value with spin arrows. The arrows, the arrow keys and the mouse wheel step it by 1 (0.1 with Shift) and rebuild
// at once. Enter is OK, Esc is Cancel; a click outside the box is OK. Cancel puts back the value from before.
let modify = null, boxApplying = 0;
export function closeModify(ok) { if (modify) modify(ok); }
// C91: anything other than the box's own tries that changes the part (an API call, another command) closes the box
// first, as 'outside': a value typed but not applied is dropped, a value applied with Rebuild (or the arrows) stays
// as the box's own Undo step. So such a change is its own step, never folded into the box's step, and the box's
// Cancel never takes it back.
partHooks.beforePush = () => { if (modify && !boxApplying) modify('outside'); };
// The same when an agent's batch starts (the person can not open the box while it works, ui/agent-hold.js): the box
// never stays open across a batch, so nothing the person does in it is folded into the batch or taken back with it.
agent.onBatch.push(on => { if (on && modify) modify('outside'); });
export function editDim(cid) {
  if (held()) return; // an agent's batch works: the person's edits wait (ui/agent-hold.js)
  const f = editing(); if (!f) return;
  const k = f.sk.cons.find(x => x.id === cid); if (!k) return;
  closeModify(true);
  const P = S.pe, ang = k.t === 'angle', signed = k.t === 'dx' || k.t === 'dy';
  const shown = () => { const c = f.sk.cons.find(x => x.id === cid) || k; return ang ? K.angleShown(c) : signed ? c.v : Math.abs(c.v); };
  const fmt = v => String(Math.round(v * 1000) / 1000);
  const dims = f.sk.cons.filter(x => K.DIMS.has(x.t)), name = `D${dims.findIndex(x => x.id === cid) + 1}@${f.name}`;
  // the Undo cap is held while the box is open, so undo0 stays the index of its one step with a full history. The
  // hold is owned by the box: it ends when the box closes, and when the sketch it edits stops being edited (the
  // sketch left, another one opened, the part undone, closed or replaced, another mode), the box is closed with it.
  // (while the box closes, done, it ends the hold itself)
  let dlg = null, done = false;
  const alive = () => done || (S.mode === 'part' && S.pe === P && editing() === f && !!dlg && dlg.isConnected);
  const endHold = holdUndo(alive, () => finish('stale')), orig = k.v, undo0 = P.undo.length;
  let applied = false;
  const host = ov.parentNode || ov; dlg = document.createElement('div');
  dlg.className = 'dimdlg'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', 'Modify ' + name);
  const b = (a, icon, t, dis) => `<button type="button" data-a="${a}" title="${t}" aria-label="${t}"${dis ? ' disabled' : ''}>${icon}</button>`;
  dlg.innerHTML = `<div class="ddh">Modify</div><div class="ddb">${b('ok', ic('ok', 'i'), 'OK (Enter)')}${b('cancel', ic('cancel', 'i'), 'Cancel (Esc)')}${b('rebuild', ic('rebuild', 'i'), 'Rebuild with this value')}${b('rev', ic('reverse', 'i'), signed ? 'Reverse the direction' : 'Only a horizontal or vertical distance has a direction', !signed)}</div>`
    + `<div class="ddn">${name.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';')}</div>`
    + `<div class="ddv"><input class="dimed" type="text" inputmode="decimal" spellcheck="false" aria-label="Value"><span class="ddu">${ang ? '°' : 'mm'}</span><span class="dds"><button type="button" data-a="up" title="Up" aria-label="Increase" tabindex="-1">▲</button><button type="button" data-a="dn" title="Down" aria-label="Decrease" tabindex="-1">▼</button></span></div>`;
  const box = dlg.querySelector('input');
  box.value = fmt(shown());
  const lab = ov.querySelector(`.dim[data-k="${cid}"]`), hr = host.getBoundingClientRect(), lr = lab ? lab.getBoundingClientRect() : null;
  const W = host.clientWidth || 800, H = host.clientHeight || 600;
  const x = lr && lr.width ? lr.right - hr.left + 8 : W / 2, y = lr && lr.height ? lr.top - hr.top : H / 3;
  dlg.style.left = Math.max(4, Math.min(x, W - 214)) + 'px'; dlg.style.top = Math.max(4, Math.min(y, H - 120)) + 'px';
  host.append(dlg); box.focus(); box.select();
  // value typed -> value stored in the constraint
  const toV = v => {
    if (ang) { if (!(v > 0 && v < 180)) { toast('Type an angle between 0 and 180'); return null; } return K.angleFromShown(f.sk.cons.find(x => x.id === cid) || k, v); }
    if (signed) return v;
    if (!(v > 0)) { toast('Enter a size above 0'); return null; }
    return v;
  };
  const read = () => { const v = parseValue(box.value, ang); if (!Number.isFinite(v)) { toast('Type a number, such as 25 or 10+2.5'); return null; } return toV(v); };
  // One undo step for the whole box: later tries replace the first one.
  const apply = v => {
    const c = f.sk.cons.find(x => x.id === cid); if (!c || v == null) return false;
    if (Math.abs(c.v - v) < 1e-12) return true;
    let ok; boxApplying++; try { ok = setDim(cid, v); } finally { boxApplying--; }
    if (ok) { if (applied && P.undo.length > undo0 + 1) P.undo.splice(undo0 + 1); applied = true; }
    return ok;
  };
  const off = e => { if (!dlg.contains(e.target)) finish(true); };
  function finish(ok) {
    if (done) return; done = true; modify = null;
    try { finish0(ok); } finally { endHold(); }
  }
  function finish0(ok) {
    document.removeEventListener('pointerdown', off, true);
    let v = null; if (ok === true && editing() === f) v = read();
    dlg.remove();
    // 'stale': its sketch is no longer edited; 'outside': something else is about to change the part (C91). What was
    // applied stays (its own step), nothing more is tried.
    if (ok === 'stale' || ok === 'outside' || editing() !== f) return;
    if (ok) { if (v != null) apply(v); return; }
    if (applied) { const c = f.sk.cons.find(x => x.id === cid); if (c && c.v !== orig) { partUndoTo(undo0); } }
  }
  // puts the part back as it was when the box opened, without leaving a redo step
  function partUndoTo(n) {
    if (P.undo.length <= n) return;
    const keep = P.undo[n]; P.undo.length = n; S.part = JSON.parse(keep);
    P.pend = null; resolve(); persistPart(); partHooks.rebuild();
  }
  modify = finish;
  const step = (dir, e) => {
    const cur = parseValue(box.value, ang), base = Number.isFinite(cur) ? cur : shown();
    const d = (e && e.shiftKey ? 0.1 : 1) * dir; let v = Math.round((base + d) * 1000) / 1000;
    if (!signed && v <= 0) v = ang ? Math.min(base, 0.1) : Math.max(base / 2, 0.001);
    if (ang && v >= 180) v = 179.9;
    box.value = fmt(v);
    const sv = toV(v); if (sv != null && !apply(sv)) box.value = fmt(shown());
    box.focus();
  };
  dlg.addEventListener('pointerdown', e => e.stopPropagation());
  dlg.addEventListener('click', e => {
    const a = e.target.closest('button'); if (!a || a.disabled) return;
    switch (a.dataset.a) {
      case 'ok': finish(true); break;
      case 'cancel': finish(false); break;
      case 'rebuild': { const v = read(); if (v != null && !apply(v)) box.value = fmt(shown()); box.focus(); box.select(); break; }
      case 'rev': { const v = read(); if (v != null) { box.value = fmt(-v); if (!apply(-v)) box.value = fmt(shown()); } box.focus(); break; }
      case 'up': step(1, e); break;
      case 'dn': step(-1, e); break;
    }
  });
  dlg.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); step(e.deltaY < 0 ? 1 : -1, e); }, { passive: false });
  box.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? 1 : -1, e); }
  });
  dlg.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') finish(false); });
  setTimeout(() => { if (!done) document.addEventListener('pointerdown', off, true); }, 0);
}

// ---------- select and drag ----------
let drag = null;
function selClick(f, e, h) {
  const P = S.pe, add = e.ctrlKey || e.metaKey || e.shiftKey;
  P.focus = null; // a row lit in the Properties lists goes out when the selection changes in the sketch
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
    if (P.dlg && P.dlg.pick) { if (held()) return; const b = pickBody(e, pickWants(P.dlg.pick)); P.down = { x: e.clientX, y: e.clientY, pick: b, empty: !b }; return; }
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
    // the origin cannot be dragged, and a Ctrl- or Shift-click only adds to the selection (a hand that shakes
    // a little while picking must not move the point); leave the view's controls on for the next drag
    if (h.ref === 'O' || e.ctrlKey || e.metaKey || e.shiftKey) { controls.enabled = true; return; }
    drag = { held: agentWorking(), f, ref: h.ref, k: h.k === 'pt' ? 'pt' : 'ent', p0: p, q0: h.k === 'pt' ? [...K.pt(f.sk, h.ref)] : null, a0: ent && ent.a ? [...ent.a] : null, b0: ent && ent.b ? [...ent.b] : null, moved: false, x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
    return;
  }
  if (held()) return; // a drawing tool's click is an edit: it waits for the agent's batch (the view still turns)
  e.stopImmediatePropagation(); controls.enabled = false;
  P.down = { x: e.clientX, y: e.clientY, tool: 1 };
  // keep the release on the canvas even when it happens outside it, or the view stayed locked after the click
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
}
let hovT = 0, hovX = -1e9, hovY = -1e9;
function onMove(e) {
  if (S.mode !== 'part') return;
  const f = editing(), P = S.pe;
  if (drag && e.pointerType === 'mouse' && !(e.buttons & 1)) { onUp({ button: 0, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }); return; }
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return;
    if (drag.held) { if (!drag.told) { drag.told = 1; held(); } return; } // an agent's batch works: no drag edit
    if (!drag.moved) { drag.moved = true; pushPartUndo(); }
    const p = at2(e, f.plane); if (!p) return;
    resolve(dragPulls(f, drag, p)); partHooks.redraw(true);
    return;
  }
  if (e.buttons) return;
  const now = performance.now(); if (now - hovT < 30) return;
  if (!f) {
    // picking the body casts a ray through every face: skip it until the mouse has gone 2 px
    if (Math.hypot(e.clientX - hovX, e.clientY - hovY) < 2) return;
    hovT = now; hovX = e.clientX; hovY = e.clientY;
    if (!P.dlg || P.dlg.pick) {
      const b = pickBody(e, P.dlg ? pickWants(P.dlg.pick) : undefined), hv = b ? { kind: b.kind, i: b.i } : null;
      if (JSON.stringify(hv) !== JSON.stringify(P.bhov || null)) { P.bhov = hv; partHooks.redraw(true); }
      if (b) { if (P.hoverPlane) { P.hoverPlane = null; partHooks.redraw(true); } return; }
    }
    setRay(e); const h = ray.intersectObjects(planeMeshes(), false)[0], k = h ? h.object.userData.plane : null;
    if (k !== P.hoverPlane) { P.hoverPlane = k; partHooks.redraw(); }
    return;
  }
  hovT = now;
  const p = at2(e, f.plane);
  if (p) $('#co').textContent = `X ${nf(p[0], 2)}  Y ${nf(p[1], 2)} mm`;
  let changed = hover(f, e);
  const h = p && !DRAW_TOOLS.has(P.tool) ? hitAt(f, p, P.pend && P.pend.skip ? P.pend.skip : []) : null, ref = h ? h.ref : null;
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
  if (d.tool) { try { canvas.releasePointerCapture(e.pointerId); } catch (_) { } }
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
// Right-click in a sketch ends the tool in progress (Esc does the same). Outside a sketch, a right-click on an
// origin plane or a face of the body selects it and opens its context toolbar (Sketch, Normal To, ...).
export function sketchRightClick(e) {
  const P = S.pe; if (!P) return false;
  if (P.pend) { cancelPend(); return true; }
  if (!e || P.fi >= 0 || P.dlg) return false;
  let t = null;
  const b = pickBody(e, { face: true, edge: false });
  if (b) t = { face: b };
  else { setRay(e); const h = ray.intersectObjects(planeMeshes(), false)[0]; if (h) t = { plane: h.object.userData.plane }; }
  if (!t) return false;
  partHooks.viewMenu(e.clientX, e.clientY, t);
  return true;
}

export function init() {
  partHooks.rightClick = sketchRightClick;
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove, { capture: true });
  canvas.addEventListener('pointerup', onUp, { capture: true });
  canvas.addEventListener('pointerleave', () => { const P = S.pe; if (S.mode === 'part' && P && (P.infer || P.dimPrev || (P.fi >= 0 && P.bhov))) { P.infer = null; P.dimPrev = null; if (P.fi >= 0) P.bhov = null; lastHover = ''; partHooks.redraw(true); } });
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
    if (e.button !== 0) { // right and middle drag pan over a label as anywhere else in the view
      e.preventDefault();
      canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: e.pointerId, pointerType: e.pointerType, button: e.button, buttons: e.buttons, clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));
      return;
    }
    e.preventDefault(); e.stopPropagation();
    const P = S.pe, id = el.dataset.k, add = e.ctrlKey || e.metaKey || e.shiftKey;
    P.sel = add ? (P.sel.includes(id) ? P.sel.filter(r => r !== id) : [...P.sel, id]) : [id];
    partHooks.redraw();
  });
  ov.addEventListener('contextmenu', e => e.preventDefault());
  ov.addEventListener('dblclick', e => { const el = e.target.closest('.dim'); if (el) { e.preventDefault(); editDim(el.dataset.k); } });
}
export { deleteSel };
