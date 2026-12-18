// Motion of a designed component: drivers (motors) on the free degrees of freedom of its parts.
// A driver moves one part along or about an axis relative to its reference part (the part it is
// mated to on the way to a fixed part), so a motion stacked on another moving part rides with it.
// After the drivers are applied, the mate solver brings every undriven part back onto its mates.
// No DOM, so it runs in Node tests. Units: mm, degrees, seconds.
import * as THREE from 'three';
import { slotKeys } from '../mates/geometry.js';
import { solveMates } from '../mates/solver.js';
import { prof, recip } from './kinematics.js';

const D2R = Math.PI / 180, V3 = THREE.Vector3, M4 = THREE.Matrix4;
const F = (k, l, u, o = {}) => ({ k, l, u, ...o });
const SEL = (k, l, opts, o = {}) => ({ k, l, opts, ...o });

// Driver fields the Properties pane shows, for a linear (lin) and a rotary (rot) motion.
// Positions are measured from where the part sits in the assembly (0 = as mated).
export const DRV = {
  lin: [
    SEL('mode', 'Motion type', [['recip', 'Back and forth A ↔ B'], ['once', 'Once from A → B'], ['stop', 'Stay at A']]),
    F('A', 'Limit A (start)', 'mm'), F('B', 'Limit B', 'mm', { show: d => d.mode !== 'stop' }),
    F('v', 'Speed', 'mm/s', { min: 0, show: d => d.mode !== 'stop' }),
    F('acc', 'Acceleration', 'mm/s²', { min: 0, show: d => d.mode !== 'stop' }),
    F('dA', 'Dwell at A', 's', { min: 0, show: d => d.mode === 'recip' }),
    F('dB', 'Dwell at B', 's', { min: 0, show: d => d.mode === 'recip' }),
    F('delay', 'Start delay', 's', { min: 0, show: d => d.mode !== 'stop' }),
  ],
  rot: [
    SEL('mode', 'Motion type', [['osc', 'Swing between angles A ↔ B'], ['once', 'Once from A → B'], ['cont', 'Continuous'], ['index', 'Indexing'], ['stop', 'Stay at A']]),
    F('A', 'Angle A (start)', '°'), F('B', 'Angle B', '°', { show: d => d.mode === 'osc' || d.mode === 'once' }),
    F('step', 'Index angle', '°', { min: 1, show: d => d.mode === 'index' }),
    F('v', 'Angular speed', '°/s', { min: 0, show: d => d.mode !== 'stop' }),
    F('acc', 'Angular acceleration', '°/s²', { min: 0, show: d => d.mode !== 'stop' && d.mode !== 'cont' }),
    F('dA', 'Dwell at A', 's', { min: 0, show: d => d.mode === 'osc' }),
    F('dB', 'Dwell at B (or after each index)', 's', { min: 0, show: d => d.mode === 'osc' || d.mode === 'index' }),
    SEL('dir', 'Direction', [[1, 'Counterclockwise (+)'], [-1, 'Clockwise (−)']], { num: 1, show: d => d.mode === 'cont' || d.mode === 'index' }),
    F('delay', 'Start delay', 's', { min: 0, show: d => d.mode !== 'stop' }),
  ],
};
const DEF = {
  lin: { mode: 'recip', A: 0, B: 100, v: 100, acc: 500, dA: 0.5, dB: 0.5, delay: 0 },
  rot: { mode: 'osc', A: 0, B: 90, step: 90, v: 45, acc: 180, dA: 0.5, dB: 0.5, dir: 1, delay: 0 },
};
export const newDriver = (part, k, axis, pt, over = {}) => ({ id: 'd' + Math.random().toString(36).slice(2, 8), part, k, ax: axis.slice(), pt: pt.slice(), ...DEF[k], ...over });

// Driver position at time t: mm along the axis (lin) or degrees about it (rot).
export function driverValue(d, t) {
  const n = x => +x || 0;
  if (d.k === 'lin') return recip(t, n(d.A), n(d.B), d.v, d.acc, n(d.dA), n(d.dB), n(d.delay), d.mode);
  const A = n(d.A), dir = +d.dir < 0 ? -1 : 1, tt = t - n(d.delay);
  if (d.mode === 'stop' || tt <= 0) return A;
  if (d.mode === 'osc' || d.mode === 'once') return recip(t, A, n(d.B), d.v, d.acc, n(d.dA), n(d.dB), n(d.delay), d.mode === 'osc' ? 'recip' : 'once');
  if (d.mode === 'cont') return A + dir * n(d.v) * tt;
  const m = prof(d.step, d.v, d.acc), cyc = m.T + Math.max(n(d.dB), 0);
  if (cyc <= 0) return A;
  const k = Math.floor(tt / cyc);
  return A + dir * (k * Math.abs(n(d.step)) + m.p(tt - k * cyc));
}
// Rigid motion (in the component's frame) a driver gives at value x.
export function driverMatrix(d, x) {
  const a = new V3(...d.ax).normalize();
  if (d.k === 'lin') return new M4().makeTranslation(a.x * x, a.y * x, a.z * x);
  const p = new V3(...d.pt);
  return new M4().makeTranslation(p.x, p.y, p.z).multiply(new M4().makeRotationAxis(a, x * D2R)).multiply(new M4().makeTranslation(-p.x, -p.y, -p.z));
}

// Keep only well-formed drivers on parts that exist.
export function fixDrivers(list, ids) {
  if (!Array.isArray(list)) return [];
  const n3 = a => Array.isArray(a) && a.length === 3 && a.every(x => Number.isFinite(+x)) ? a.map(x => +x) : null;
  return list.filter(d => d && ids.has(String(d.part)) && DRV[d.k] && n3(d.ax) && n3(d.pt) && new V3(...n3(d.ax)).length() > 1e-6).map(d => {
    const o = { id: String(d.id || 'd' + Math.random().toString(36).slice(2, 8)), part: String(d.part), k: d.k, ax: n3(d.ax), pt: n3(d.pt) };
    if (d.name) o.name = String(d.name);
    for (const f of DRV[d.k]) {
      if (f.opts) o[f.k] = f.opts.some(([v]) => String(v) === String(d[f.k])) ? (f.num ? +d[f.k] : String(d[f.k])) : DEF[d.k][f.k];
      else o[f.k] = Number.isFinite(+d[f.k]) ? (f.min != null ? Math.max(f.min, +d[f.k]) : +d[f.k]) : DEF[d.k][f.k];
    }
    return o;
  });
}

// Reference part of every part: a breadth-first walk over the mates, starting at the fixed parts.
// Returns { order: [ids, nearest the fixed parts first], ref: Map(id → ref id or null) }.
export function refParts(doc) {
  const items = doc.items || [], adj = new Map(items.map(i => [i.id, new Set()]));
  for (const m of doc.mates || []) {
    const ids = [...new Set(slotKeys(m).map(k => m[k] && m[k].id).filter(id => adj.has(id)))];
    for (const a of ids) for (const b of ids) if (a !== b) adj.get(a).add(b);
  }
  const ref = new Map(), order = [], seen = new Set();
  const q = items.filter(i => i.fixed).map(i => i.id);
  if (!q.length && items.length) q.push(items[0].id);
  for (const id of q) { seen.add(id); ref.set(id, null); }
  while (q.length) {
    const id = q.shift(); order.push(id);
    for (const nb of adj.get(id) || []) if (!seen.has(nb)) { seen.add(nb); ref.set(nb, id); q.push(nb); }
  }
  for (const i of items) if (!seen.has(i.id)) { ref.set(i.id, null); order.push(i.id); }
  return { order, ref };
}

export class Mechanism {
  constructor(world, doc) {
    this.world = world; this.doc = doc;
    world.root.updateMatrixWorld(true);
    this.home = new Map();
    for (const it of doc.items || []) { const r = world.rt.get(it.id); if (r) this.home.set(it.id, r.g.matrix.clone()); }
    const { order, ref } = refParts(doc);
    this.order = order; this.ref = ref;
    this.drivers = fixDrivers(doc.drivers, new Set(this.home.keys())).filter(d => !(world.item(d.part) || {}).fixed);
    this.moved = false;
  }
  setPose(id, M) { const g = this.world.rt.get(id).g; M.decompose(g.position, g.quaternion, g.scale); g.updateMatrix(); }
  // Put every part back where it was assembled.
  reset() {
    if (!this.moved) return;
    for (const [id, M] of this.home) this.setPose(id, M);
    this.world.root.updateMatrixWorld(true); this.moved = false;
  }
  apply(t) {
    const W = this.world, cur = new Map(), driven = new Set(this.drivers.map(d => d.part));
    for (const id of this.order) {
      const H = this.home.get(id); if (!H) continue;
      const it = W.item(id);
      if (!it || it.fixed) { cur.set(id, H.clone()); continue; }
      const r = this.ref.get(id), RH = r && this.home.get(r), RC = r && cur.get(r);
      const P = RH && RC ? RC.clone().multiply(RH.clone().invert()) : new M4();
      for (const d of this.drivers) if (d.part === id) P.multiply(driverMatrix(d, driverValue(d, t)));
      const M = P.multiply(H); cur.set(id, M); this.setPose(id, M);
    }
    W.root.updateMatrixWorld(true);
    this.moved = true;
    if ((this.doc.mates || []).length) {
      const held = [];
      for (const id of driven) { const it = W.item(id); if (it && !it.fixed) { it.fixed = 1; held.push(it); } }
      try { this.res = solveMates(W, this.doc, 8, { quick: true }); } finally { for (const it of held) delete it.fixed; }
    }
  }
}
