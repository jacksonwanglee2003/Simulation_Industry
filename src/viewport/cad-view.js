// What the Part environment draws: the origin planes, the sketches (the one being edited in the colors
// that show how well it is defined) and the HTML labels of its dimensions and relations.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { S } from '../core/state.js';
import { $, V3, esc, nf } from '../core/util.js';
import { CON_NAMES, DIMS, PLANES, angleShown, arcSpan, frameOf, kind, measure, owner, polar, pt, sub, add, mul, dot, len, dist, cross } from '../cad/sketch.js';
import { camera, renderer, scene, stage } from './scene.js';

export const cadRoot = new THREE.Group(); cadRoot.name = 'cad'; cadRoot.visible = false; scene.add(cadRoot);
const planeG = new THREE.Group(), sketchG = new THREE.Group(), activeG = new THREE.Group();
cadRoot.add(planeG, sketchG, activeG);
export const ov = document.createElement('div'); ov.id = 'skov'; stage.append(ov);

export const COL = { under: '#2f7cf6', over: '#e5484d', sel: '#f08c00', hov: '#fab005', other: '#8a929c', dim: '#9c5cf0', plane: '#4c9aff', snap: '#f08c00', infer: '#2f7cf6' };
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); };
export const fullCol = () => isDark() ? '#eef0f2' : '#111418';
// other sketches while one is being edited: faded, as SolidWorks shows what is not part of the open sketch
const faintCol = () => isDark() ? '#4d555f' : '#c4cad1';

// ---------- plane frames ----------
export function basis(plane) { const f = frameOf(plane); return { o: new V3(...f.o), x: new V3(...f.x), y: new V3(...f.y), n: new V3(...f.n) }; }
export function w3(plane, p) { const b = basis(plane); return b.o.clone().addScaledVector(b.x, p[0]).addScaledVector(b.y, p[1]); }
// Size of one screen pixel in mm at a point of the model.
export function pxAt(p3) {
  const h = stage.clientHeight || 600, d = camera.position.distanceTo(p3);
  return 2 * d * Math.tan(camera.fov * Math.PI / 360) / h;
}
export function toScreen(p3) {
  const v = p3.clone().project(camera), w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, z: v.z };
}

// ---------- fat lines ----------
const mats = new Map();
function mat(color, w, dashed, depth) {
  const k = color + w + (dashed ? 'd' : '') + (depth ? 'z' : '');
  if (!mats.has(k)) {
    const m = new LineMaterial({ color, linewidth: w, dashed: !!dashed, dashSize: 4, gapSize: 3, worldUnits: false, depthTest: !!depth, transparent: true });
    mats.set(k, m);
  }
  const m = mats.get(k); m.resolution.set(stage.clientWidth || 800, stage.clientHeight || 600); return m;
}
// Adds polylines (arrays of 3D points) as one fat line object.
// depth: hidden by the body where it is behind it (sketches other than the one being edited).
function addLines(g, polys, color, w = 2, dashed = false, order = 10, depth = false) {
  const pos = [];
  for (const P of polys) for (let i = 0; i + 1 < P.length; i++) pos.push(P[i].x, P[i].y, P[i].z, P[i + 1].x, P[i + 1].y, P[i + 1].z);
  if (!pos.length) return null;
  const geo = new LineSegmentsGeometry(); geo.setPositions(pos);
  const o = new LineSegments2(geo, mat(color, w, dashed, depth)); o.renderOrder = order; o.userData.nopick = 1;
  if (dashed) o.computeLineDistances();
  g.add(o); return o;
}
// Fat-line materials are shared and kept; every other geometry and material is freed with its object.
function clear(g) { for (const o of [...g.children]) { g.remove(o); o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material && !x.material.isLineMaterial) x.material.dispose(); }); } }

// ---------- origin planes ----------
const PL_COL = { XY: 0x4c9aff, XZ: 0x4c9aff, YZ: 0x4c9aff };
function drawPlanes() {
  clear(planeG);
  const s = 120;
  const hid = new Set((S.part && S.part.hidePl) || []);
  for (const k of ['XY', 'XZ', 'YZ']) {
    if (hid.has(k) && !(S.pe && S.pe.plane === k)) continue; // hidden (Hide in the FeatureManager); a picked plane still shows
    const b = basis(k), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => b.o.clone().addScaledVector(b.x, u * s).addScaledVector(b.y, v * s));
    const geo = new THREE.BufferGeometry().setFromPoints([c[0], c[1], c[2], c[0], c[2], c[3]]); geo.computeVertexNormals();
    const on = S.pe && (S.pe.plane === k || S.pe.hoverPlane === k);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: PL_COL[k], transparent: true, opacity: on ? 0.28 : 0.08, side: THREE.DoubleSide, depthWrite: false }));
    m.userData.plane = k; m.renderOrder = 1; planeG.add(m);
    addLines(planeG, [[...c, c[0]]], on ? COL.sel : COL.plane, on ? 2 : 1, false, 2);
  }
}
export const planeMeshes = () => planeG.children.filter(o => o.isMesh);

// ---------- sketches ----------
const segN = e => Math.max(12, Math.ceil((e.t === 'circle' ? 2 * Math.PI : arcSpan(e)) / (Math.PI / 48)));
export function curve2(e) {
  if (e.t === 'line') return [e.a, e.b];
  if (e.t === 'point') return [];
  const n = segN(e), a0 = e.t === 'arc' ? e.a0 : 0, span = e.t === 'circle' ? 2 * Math.PI : arcSpan(e), out = [];
  for (let i = 0; i <= n; i++) out.push(polar(e.c, e.r, a0 + span * i / n));
  return out;
}
// What a row picked in the Properties lists points at (P.focus): the item itself, or every item a relation
// or dimension ties together. It is drawn lit, as SolidWorks lights what is picked in those lists.
export function focusRefs(f) {
  const P = S.pe, id = P && P.focus; if (!id || !f) return new Set();
  const k = f.sk.cons.find(x => x.id === id);
  return new Set(k ? k.r : [id]);
}
function entColor(f, e, active) {
  if (!active) return S.pe && S.pe.fi >= 0 ? faintCol() : COL.other;
  const P = S.pe;
  if (focusRefs(f).has(e.id)) return COL.hov; // lit from the lists: stands out from the rest of the selection
  if (P.sel.includes(e.id)) return COL.sel;
  if (P.hover === e.id) return COL.hov;
  const st = P.st;
  if (st && st.state === 'over' && S.part && conflictEnts(f).has(e.id)) return COL.over;
  return P.es[e.id] === 'under' ? COL.under : fullCol();
}
// Entities touched by conflicting or redundant constraints.
export function conflictEnts(f) {
  const st = S.pe.st, bad = new Set([...(st?.conflict || []), ...(st?.redundant || [])]), out = new Set();
  for (const k of f.sk.cons) if (bad.has(k.id)) for (const r of k.r) out.add(owner(r));
  return out;
}
function drawSketch(g, f, active) {
  const by = new Map(), foc = active ? focusRefs(f) : new Set();
  for (const e of f.sk.ents) {
    if (e.t === 'point') continue;
    const key = entColor(f, e, active) + (e.cons ? '|d' : '') + (active && (S.pe.sel.includes(e.id) || S.pe.hover === e.id || foc.has(e.id)) ? '|w' : '');
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(curve2(e).map(p => w3(f.plane, p)));
  }
  for (const [key, polys] of by) addLines(g, polys, key.split('|')[0], key.includes('|w') ? 3 : active ? 2 : 1.5, key.includes('|d'), active ? 20 : 10, !active);
  if (!active) return;
  // points: end points, centers and point entities, as small squares; a selected, pointed-at or lit point
  // is drawn larger on top, so it can be told from the others at a glance
  const P = S.pe, pts = [], cols = [], big = [], bcols = [];
  const lit = ref => foc.has(ref) ? COL.hov : P.sel.includes(ref) ? COL.sel : P.hover === ref ? COL.hov : null;
  const push = (ref, p) => {
    const L = lit(ref), c = new THREE.Color(L || (P.free.has(ref) ? COL.under : fullCol()));
    if (L) { big.push(w3(f.plane, p)); bcols.push(c.r, c.g, c.b); return; }
    pts.push(w3(f.plane, p)); cols.push(c.r, c.g, c.b);
  };
  for (const e of f.sk.ents) {
    if (e.t === 'line') { push(e.id + '.a', e.a); push(e.id + '.b', e.b); }
    else if (e.t === 'point') push(e.id + '.p', e.p);
    else { push(e.id + '.c', e.c); if (e.t === 'arc') { push(e.id + '.s', polar(e.c, e.r, e.a0)); push(e.id + '.e', polar(e.c, e.r, e.a0 + arcSpan(e))); } }
  }
  const dots = (list, cl, size, order) => {
    if (!list.length) return;
    const geo = new THREE.BufferGeometry().setFromPoints(list); geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    const m = new THREE.Points(geo, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true }));
    m.renderOrder = order; m.userData.nopick = 1; m.userData.kind = size > 7 ? 'litpts' : 'pts'; g.add(m);
  };
  dots(pts, cols, 7, 30); dots(big, bcols, 11, 33);
  // origin point and axes of the sketch; the origin turns orange when selected, yellow when pointed at or lit
  const oc = lit('O');
  const o = new THREE.Points(new THREE.BufferGeometry().setFromPoints([w3(f.plane, [0, 0])]), new THREE.PointsMaterial({ size: oc ? 12 : 8, sizeAttenuation: false, color: oc || '#e5484d', depthTest: false, transparent: true }));
  o.renderOrder = oc ? 34 : 31; o.userData.nopick = 1; o.userData.kind = 'origin'; g.add(o);
  const ax = 60;
  addLines(g, [[w3(f.plane, [0, 0]), w3(f.plane, [ax, 0])]], '#e5484d', 1.5, false, 5);
  addLines(g, [[w3(f.plane, [0, 0]), w3(f.plane, [0, ax])]], '#2f9e44', 1.5, false, 5);
  // in-progress tool preview
  if (P.preview && P.preview.length) addLines(g, P.preview.map(poly => poly.map(p => w3(f.plane, p))), COL.sel, 1.5, true, 25);
  // what the pointer snaps to: a marker on the spot and dotted inference lines to the points it lines up with
  const I = P.infer;
  if (I) {
    if (I.guides && I.guides.length) addLines(g, I.guides.map(([a, b]) => [w3(f.plane, a), w3(f.plane, b)]), COL.infer, 1, true, 24);
    if (I.kind && I.kind !== 'align') {
      const m = new THREE.Points(new THREE.BufferGeometry().setFromPoints([w3(f.plane, I.p)]), new THREE.PointsMaterial({ size: 10, sizeAttenuation: false, color: COL.snap, depthTest: false, transparent: true }));
      m.renderOrder = 32; m.userData.nopick = 1; g.add(m);
    }
  }
  drawDims(g, f);
}

// ---------- dimensions ----------
// Where a dimension's label goes when it has no place of its own.
export function dimAnchor(sk, k) {
  const r = k.r, K = r.map(x => kind(sk, x));
  const P = x => pt(sk, x), E = x => sk.ents.find(e => e.id === x);
  if (k.t === 'radius' || k.t === 'diameter') { const e = E(r[0]); return polar(e.c, e.r * 1.35, Math.PI / 4); }
  if (k.t === 'angle') { const [p, q] = lineEndsOf(sk, r[0]), [s, t] = lineEndsOf(sk, r[1]); return mul(add(add(p, q), add(s, t)), 0.25); }
  const [p, q] = dimPts(sk, k); const m = mul(add(p, q), 0.5), u = sub(q, p), l = len(u) || 1, n = [-u[1] / l, u[0] / l];
  const off = Math.max(l * 0.15, 8);
  if (k.t === 'dx') return [m[0], Math.max(p[1], q[1]) + off];
  if (k.t === 'dy') return [Math.max(p[0], q[0]) + off, m[1]];
  return add(m, mul(n, off));
}
function lineEndsOf(sk, r) { if (r === 'H') return [[0, 0], [1, 0]]; if (r === 'V') return [[0, 0], [0, 1]]; const e = sk.ents.find(x => x.id === r); return [e.a, e.b]; }
// The two points a linear dimension measures between.
export function dimPts(sk, k) {
  const r = k.r, K = r.map(x => kind(sk, x));
  if (r.length === 1) return lineEndsOf(sk, r[0]);
  if (K[0] === 'pt' && K[1] === 'pt') return [pt(sk, r[0]), pt(sk, r[1])];
  const foot = (p, lr) => { const [a, b] = lineEndsOf(sk, lr), u = sub(b, a); return add(a, mul(u, dot(sub(p, a), u) / dot(u, u))); };
  if (K[0] === 'pt') { const p = pt(sk, r[0]); return [p, foot(p, r[1])]; }
  const p = lineEndsOf(sk, r[1])[0]; return [foot(p, r[0]), p];
}
function drawDims(g, f) {
  const sk = f.sk, polys = [];
  for (const k of dimsOf(sk)) {
    const o = k.o || dimAnchor(sk, k);
    if (k.t === 'radius' || k.t === 'diameter') {
      const e = sk.ents.find(x => x.id === k.r[0]); if (!e) continue;
      const u = sub(o, e.c), l = len(u) || 1, rim = add(e.c, mul(u, e.r / l));
      polys.push(k.t === 'radius' ? [e.c, o] : [add(e.c, mul(u, -e.r / l)), o], [rim, rim]);
    } else if (k.t === 'angle') {
      const [p, q] = lineEndsOf(sk, k.r[0]), [s, t] = lineEndsOf(sk, k.r[1]);
      const u = sub(q, p), v = sub(t, s), den = cross(u, v); if (Math.abs(den) < 1e-12) continue;
      const X = add(p, mul(u, cross(sub(s, p), v) / den)), R = Math.max(dist(X, o), 5), w = sub(o, X);
      // the arc runs between the two rays that bound the label's sector
      const su = cross(w, v) / den < 0 ? -1 : 1, sv = (k.sup ? -1 : 1) * su, U = mul(u, su), Vv = mul(v, sv);
      const a1 = Math.atan2(U[1], U[0]), sp = Math.atan2(cross(U, Vv), dot(U, Vv));
      const arc = []; for (let i = 0; i <= 24; i++) arc.push(polar(X, R, a1 + sp * i / 24));
      polys.push(arc);
    } else {
      const [p, q] = dimPts(sk, k);
      let p2, q2;
      if (k.t === 'dx') { p2 = [p[0], o[1]]; q2 = [q[0], o[1]]; }
      else if (k.t === 'dy') { p2 = [o[0], p[1]]; q2 = [o[0], q[1]]; }
      else { const u = sub(q, p), l = len(u) || 1, n = [-u[1] / l, u[0] / l], off = dot(sub(o, p), n); p2 = add(p, mul(n, off)); q2 = add(q, mul(n, off)); }
      polys.push([p, p2], [q, q2], [p2, q2]);
    }
  }
  addLines(g, polys.map(P => P.map(p => w3(f.plane, p))), COL.dim, 1, false, 15);
}

// The sketch's dimensions, plus the one Smart Dimension would place where the pointer is.
const dimsOf = sk => { const D = sk.cons.filter(k => DIMS.has(k.t)); if (S.pe && S.pe.dimPrev) D.push(S.pe.dimPrev); return D; };

// ---------- labels ----------
// Glyphs shown by the cursor for what it snaps to, and for the relation a line being drawn will take.
const SN = (d, extra = '') => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${extra}`;
export const SNAP_GLYPH = {
  end: [SN('<rect x="4.5" y="4.5" width="7" height="7" fill="currentColor" stroke="none"/><path d="M1 15L4.5 11.5"/>'), 'Endpoint'],
  cen: [SN('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v6M5 8h6"/>'), 'Center'],
  mid: [SN('<path d="M1.5 12.5L14.5 3.5"/><path d="M8 5l3 3-3 3-3-3z" fill="currentColor"/>'), 'Midpoint'],
  quad: [SN('<circle cx="8" cy="9" r="5.5"/><circle cx="8" cy="3.5" r="2" fill="currentColor" stroke="none"/>'), 'Quadrant'],
  int: [SN('<path d="M3 3l10 10M13 3L3 13"/><circle cx="8" cy="8" r="1.8" fill="currentColor" stroke="none"/>'), 'Intersection'],
  on: [SN('<path d="M2 12c2-6 10-9 12-8"/><circle cx="8" cy="6.4" r="2" fill="currentColor" stroke="none"/>'), 'On Entity'],
  horizontal: [SN('<path d="M2 8h12" stroke-width="2"/>'), 'Horizontal'],
  vertical: [SN('<path d="M8 2v12" stroke-width="2"/>'), 'Vertical'],
  perpendicular: [SN('<path d="M2.5 13.5h11M8 13.5V2.5"/><path d="M8 10.5h3v3"/>'), 'Perpendicular'],
  tangent: [SN('<circle cx="8" cy="10" r="4"/><path d="M1.5 6h13"/>'), 'Tangent'],
};
const GLYPH = { horizontal: 'H', vertical: 'V', parallel: '∥', perpendicular: '⊥', tangent: 'T', equal: '=', symmetric: '⇹', midpoint: 'M', fix: '⚓', coincident: '•', concentric: '◎', coradial: '◉', collinear: '⋯' };
let labels = [];
export function dimText(k) {
  if (k.t === 'angle') return nf(angleShown(k), 2) + '°';
  if (k.t === 'diameter') return 'Ø' + nf(k.v, 3);
  if (k.t === 'radius') return 'R' + nf(k.v, 3);
  return nf(Math.abs(k.v), 3);
}
function buildLabels(f) {
  ov.innerHTML = ''; labels = [];
  if (!f) return;
  const I = S.pe.infer;
  if (I && (I.rel || (I.kind && I.kind !== 'align'))) {
    const el = document.createElement('div'); el.className = 'snapg';
    const parts = [I.kind && I.kind !== 'align' ? SNAP_GLYPH[I.kind] : null, I.rel ? SNAP_GLYPH[I.rel] : null].filter(Boolean);
    el.innerHTML = parts.map(x => x[0]).join(''); el.title = parts.map(x => x[1]).join(' · ');
    ov.append(el); labels.push({ el, p: I.p, dx: 22, dy: 20 });
  }
  const sk = f.sk, st = S.pe.st, bad = new Set([...(st?.conflict || []), ...(st?.redundant || [])]);
  const mid = r => { const K = kind(sk, r); if (K === 'pt') return pt(sk, r); const e = sk.ents.find(x => x.id === r); if (!e) return null; if (e.t === 'line') return mul(add(e.a, e.b), 0.5); if (e.t === 'circle') return polar(e.c, e.r, Math.PI / 2); return polar(e.c, e.r, e.a0 + arcSpan(e) / 2); };
  let n = 0;
  for (const k of [...sk.cons, ...(S.pe.dimPrev ? [S.pe.dimPrev] : [])]) {
    const cls = (bad.has(k.id) ? ' bad' : '') + (S.pe.sel.includes(k.id) || S.pe.focus === k.id ? ' on' : '') + (k === S.pe.dimPrev ? ' prev' : '');
    if (DIMS.has(k.t)) {
      const el = document.createElement('div'); el.className = 'dim' + cls; el.dataset.k = k.id; el.textContent = dimText(k);
      el.title = `${CON_NAMES[k.t]} · double-click to change`;
      ov.append(el); labels.push({ el, p: k.o || dimAnchor(sk, k), dx: 0, dy: 0 });
    } else if (k.t !== 'coincident' || !k.r.every(r => kind(sk, r) === 'pt')) {
      const refs = k.t === 'symmetric' ? k.r.slice(0, 2) : k.t === 'coincident' ? [k.r[0]] : k.r;
      refs.forEach((r, i) => {
        if (r === 'H' || r === 'V' || r === 'O') return;
        const p = mid(r); if (!p) return;
        const el = document.createElement('div'); el.className = 'rel' + cls; el.dataset.k = k.id; el.textContent = GLYPH[k.t] || '?';
        el.title = CON_NAMES[k.t];
        ov.append(el); labels.push({ el, p, dx: 8 + (n % 3) * 15, dy: -18 }); n++;
      });
    }
  }
}
export function placeLabels() {
  const f = S.mode === 'part' && S.pe && S.pe.fi >= 0 ? S.part.feats[S.pe.fi] : null;
  if (!f) return;
  for (const L of labels) {
    const s = toScreen(w3(f.plane, L.p));
    L.el.style.transform = `translate(${(s.x + L.dx).toFixed(1)}px,${(s.y + L.dy).toFixed(1)}px) translate(-50%,-50%)`;
    L.el.style.display = s.z > 1 ? 'none' : '';
  }
}

// ---------- redraw ----------
export function drawPart() {
  const on = S.mode === 'part';
  cadRoot.visible = on;
  ov.hidden = !on;
  if (!on) { ov.innerHTML = ''; labels = []; clear(sketchG); clear(activeG); return; } // free the sketch geometry while Part is closed
  drawPlanes();
  clear(sketchG); clear(activeG);
  const fi = S.pe.fi;
  // a sketch an extrude or revolve has used is hidden unless it is picked in the tree or its feature is open
  const used = new Set(S.part.feats.filter(f => f.t === 'extrude' || f.t === 'revolve').map(f => f.sketch));
  const dlgSk = S.pe.dlg && S.pe.dlg.f.sketch, tsk = S.pe.tsel != null && S.part.feats[S.pe.tsel] ? S.part.feats[S.pe.tsel].id : null;
  S.part.feats.forEach((f, i) => { if (f.t === 'sketch' && i !== fi && !f.hide && (!used.has(f.id) || f.id === dlgSk || f.id === tsk)) drawSketch(sketchG, f, false); });
  planeG.visible = fi < 0 && !S.pe.dlg;
  const f = fi >= 0 ? S.part.feats[fi] : null;
  if (f) drawSketch(activeG, f, true);
  buildLabels(f); placeLabels();
}
export function cadResize() { for (const m of mats.values()) m.resolution.set(stage.clientWidth || 800, stage.clientHeight || 600); }
