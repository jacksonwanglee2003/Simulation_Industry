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

function run(sk, extra) {
  const { prims, map } = toPrims(sk, extra);
  gw.clear_data();
  gw.push_primitives_and_params(prims);
  const status = gw.solve();
  const ids = list => [...new Set(list.map(x => map[x]).filter(Boolean))];
  return { status, map, conflict: ids(gw.get_gcs_conflicting_constraints()), redundant: ids(gw.get_gcs_redundant_constraints()) };
}

// Solves sk in place. drag: temporary pulls {t:'tx'|'ty'|'tr', r:[ref], v} that move geometry toward the
// mouse without overriding real constraints. Returns
//   {ok, dof, conflict:[constraint ids], redundant:[ids], state:'under'|'full'|'over'}
// When the solve fails the sketch keeps its last good geometry.
export function solve(sk, drag = []) {
  if (!gw) throw new Error('The sketch solver has not started');
  const extra = drag.map((k, i) => ({ id: 'T' + i, ...k, tmp: 1 }));
  const r = run(sk, extra);
  const ok = r.status === 0 || r.status === 1;
  if (ok) { gw.apply_solution(); readBack(sk, gw.sketch_index.get_primitives()); }
  const dof = gw.gcs.dof();
  const over = r.conflict.length || r.redundant.length || !ok;
  return { ok, dof, conflict: r.conflict, redundant: r.redundant, state: over ? 'over' : dof > 0 ? 'under' : 'full' };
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
