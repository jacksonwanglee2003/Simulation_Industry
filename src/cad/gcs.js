// Solves a sketch with PlaneGCS, FreeCAD's 2D geometric constraint solver (@salusoft89/planegcs, LGPL-2.0+).
// The module is started once with its wasm bytes; solving is synchronous after that, so dragging stays live.
import { GcsWrapper, init_planegcs_module } from '@salusoft89/planegcs';
import { arcSpan, dist, ent, ptsOf, readBack, toPrims } from './sketch.js';

let mod = null, gw = null;
// wasm: the planegcs.wasm bytes (ArrayBuffer or Uint8Array).
export async function gcsInit(wasm) {
  if (gw) return gw;
  // instantiateWasm hands the glue our bytes, so it never fetches a file
  mod = await init_planegcs_module({
    locateFile: f => f, print() { }, printErr() { },
    instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then(r => done(r.instance)); return {}; },
  });
  gw = new GcsWrapper(new mod.GcsSystem(), mod);
  gw.debug_mode = 0; // no solver chatter on the console
  return gw;
}
export const gcsReady = () => !!gw;

// Fix holds every coordinate of what it fixes, as SolidWorks' Fix does. Where another relation already holds
// one of them (Fix on a Horizontal line: its two ends are level anyway), that part of the Fix is a repeat the
// solver would call redundant; SolidWorks takes the Fix all the same, so the repeated parts are left out.
function run(sk, extra) {
  const fixes = new Set(sk.cons.filter(k => k.t === 'fix').map(k => k.id)), omit = new Set();
  for (let pass = 0; ; pass++) {
    const { prims, map } = toPrims(sk, extra, omit);
    // DogLeg is fast but can stall when a new relation moves geometry far (a point to the center of a
    // distant arc); FreeCAD's other two solvers then usually still find the answer, so they are tried in turn.
    let status = 2;
    for (const alg of [2, 1, 0]) {
      gw.clear_data();
      gw.push_primitives_and_params(prims);
      status = gw.solve(alg);
      if (status === 0 || status === 1) break;
    }
    const ids = list => [...new Set(list.map(x => map[x]).filter(Boolean))];
    const rawRed = gw.get_gcs_redundant_constraints(), conflict = ids(gw.get_gcs_conflicting_constraints()), redundant = ids(rawRed);
    const rep = rawRed.filter(x => fixes.has(map[x]));
    if (pass < 6 && rep.length && rep.length === rawRed.length && conflict.every(id => fixes.has(id))) { rep.forEach(x => omit.add(x)); continue; }
    return { status, map, conflict, redundant };
  }
}

// Solves sk in place. drag: temporary pulls {t:'tx'|'ty'|'tr', r:[ref], v} that move geometry toward the
// mouse without overriding real constraints. Returns
//   {ok, dof, conflict:[constraint ids], redundant:[ids], collapsed:[ids of lines or circles shrunk to nothing],
//    state:'under'|'full'|'over'}
// When the solve fails the sketch keeps its last good geometry.
export function solve(sk, drag = []) {
  if (!gw) throw new Error('The sketch solver has not started');
  const extra = drag.map((k, i) => ({ id: 'T' + i, ...k, tmp: 1 }));
  const size0 = sizes(sk), keep = sk.ents.map(e => JSON.parse(JSON.stringify(e)));
  const pass = x => {
    const r = run(sk, x), ok = r.status === 0 || r.status === 1;
    if (ok) { gw.apply_solution(); readBack(sk, gw.sketch_index.get_primitives()); }
    // A line shrunk to a point or a circle to no size meets every relation on paper; when the relations
    // really fight (Horizontal on a Vertical line) SolidWorks calls that over defined, and so does this.
    const s1 = sizes(sk), collapsed = drag.length ? [] : Object.keys(s1).filter(id => s1[id] < 1e-7 && size0[id] >= 1e-7);
    return { r, ok, collapsed };
  };
  let { r, ok, collapsed } = pass(extra);
  if (!drag.length && (collapsed.length || !ok)) {
    // A relation that turns a line a long way (Parallel, Symmetric about it) can make the solver take the
    // short cut of shrinking it, or stall. Solve again from the start with every size held loosely
    // (temporary pulls that give way to the real relations); if a line or circle still shrinks, hold that
    // one at its size for real in a last try, so the solver must move something else. A good try is then
    // solved once more without the holds, for the true state. If neither works, the first answer stands.
    const firm = new Set(collapsed);
    for (const strict of [false, true]) {
      if (strict && !firm.size) break;
      sk.ents.forEach((e, i) => Object.assign(e, JSON.parse(JSON.stringify(keep[i]))));
      const hold = sk.ents.filter(e => e.t !== 'point').map((e, i) => {
        const real = strict && firm.has(e.id);
        return e.t === 'line' ? { id: 'G' + i, t: 'distance', r: [e.id], v: size0[e.id], tmp: real ? 0 : 1 }
          : { id: 'G' + i, t: real ? 'radius' : 'tr', r: [e.id], v: size0[e.id], tmp: real ? 0 : 1 };
      });
      const h = pass([...extra, ...hold]);
      const good = h.ok && !h.collapsed.length && !h.r.conflict.some(id => id.startsWith('G'));
      h.collapsed.forEach(id => firm.add(id));
      if (good) { const f = pass(extra); if (f.ok && !f.collapsed.length) { ({ r, ok, collapsed } = f); return done(); } }
    }
    sk.ents.forEach((e, i) => Object.assign(e, JSON.parse(JSON.stringify(keep[i]))));
    ({ r, ok, collapsed } = pass(extra));
  }
  return done();
  function done() {
    const dof = gw.gcs.dof();
    const over = r.conflict.length || r.redundant.length || !ok || collapsed.length;
    return { ok, dof, conflict: r.conflict, redundant: r.redundant, collapsed, state: over ? 'over' : dof > 0 ? 'under' : 'full' };
  }
}

// Length of each line and radius of each circle or arc, by id.
function sizes(sk) {
  const o = {};
  for (const e of sk.ents) if (e.t === 'line') o[e.id] = dist(e.a, e.b); else if (e.t !== 'point') o[e.id] = Math.abs(e.r);
  return o;
}

// Which points (refs) and radii can still move: each is pulled a little with a temporary constraint and
// counts as free when it follows. Returns a Set of refs ('L1.a', 'C2' for a radius) that are free.
export function freeParts(sk, dof) {
  const free = new Set(); if (!gw || dof === 0) return free;
  const size = Math.max(1, ...sk.ents.map(e => e.t === 'line' ? Math.max(Math.abs(e.a[0]), Math.abs(e.a[1]), Math.abs(e.b[0]), Math.abs(e.b[1])) : e.t === 'point' ? Math.max(...e.p.map(Math.abs)) : Math.max(...e.c.map(Math.abs)) + e.r));
  const d = size * 1e-3, eps = d * 1e-3;
  const at = r => { const p = gw.sketch_index.get_primitives().find(x => x.id === r); return p ? [p.x, p.y] : null; };
  for (const e of sk.ents) {
    for (const ref of ptsOf(e)) {
      if (free.has(ref)) continue;
      const p0 = pAt(sk, ref);
      for (const [t, v] of [['tx', p0[0] + d], ['ty', p0[1] + d]]) {
        const r = run(sk, [{ id: 'T0', t, r: [ref], v, tmp: 1 }]);
        if (r.status !== 0 && r.status !== 1) continue;
        gw.apply_solution();
        const q = at(ref); if (q && dist(q, p0) > eps) { free.add(ref); break; }
      }
    }
    if (e.t === 'circle' || e.t === 'arc') {
      const r = run(sk, [{ id: 'T0', t: 'tr', r: [e.id], v: e.r + d, tmp: 1 }]);
      if (r.status === 0 || r.status === 1) gw.apply_solution();
      const g = gw.sketch_index.get_primitives().find(x => x.id === e.id);
      if ((r.status === 0 || r.status === 1) && g && Math.abs(Math.abs(g.radius) - e.r) > eps) free.add(e.id);
    }
  }
  return free;
}
function pAt(sk, ref) {
  const [id, role] = ref.split('.'), e = ent(sk, id);
  if (e.t === 'line') return e[role];
  if (e.t === 'point') return e.p;
  if (role === 'c') return e.c;
  const t = role === 's' ? e.a0 : e.a0 + arcSpan(e);
  return [e.c[0] + e.r * Math.cos(t), e.c[1] + e.r * Math.sin(t)];
}
// Entities whose points and radius are all held.
export function entState(sk, free) {
  const out = {};
  for (const e of sk.ents) out[e.id] = ptsOf(e).some(r => free.has(r)) || free.has(e.id) ? 'under' : 'full';
  return out;
}
