// Builds every Mechanical type (and every preset) with its defaults, with its smallest and odd values, and prints
// the meshes, draw calls and triangles of each model, failing on NaN positions or a model over the GPU budget
// (about 15 meshes and 2k triangles per item). Run: node scripts/mech-budget.mjs [--all] (--all: every type).
import * as THREE from 'three';
import { BUILD } from '../src/equipment/builders/index.js';
import { PRESETS, TYPES, newItem } from '../src/equipment/catalog.js';

const all = process.argv.includes('--all');
const types = Object.keys(TYPES).filter(t => all ? !['part', 'cad', 'custom'].includes(t) : TYPES[t].cat === 'Mechanical');
let bad = 0;
function stats(it) {
  const r = BUILD[it.type](it); let meshes = 0, draws = 0, tris = 0, nan = false, own = 0;
  r.g.updateMatrixWorld(true);
  r.g.traverse(o => {
    if (!o.isMesh && !o.isLineSegments) return;
    const gm = o.geometry, pos = gm.attributes.position, n = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) { nan = true; break; }
    for (const v of [o.position, o.scale]) if (![v.x, v.y, v.z].every(Number.isFinite)) nan = true;
    if (o.isInstancedMesh) for (const v of o.instanceMatrix.array) if (!Number.isFinite(v)) nan = true;
    if (!o.isMesh) return;
    meshes++; draws++; if (!o.userData.deco && !o.userData.nopick) own++;
    tris += n * (gm.index ? gm.index.count : pos.count) / 3;
  });
  const b = new THREE.Box3().setFromObject(r.g), s = b.getSize(new THREE.Vector3());
  if (![b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every(Number.isFinite)) nan = true;
  for (const [k, m] of Object.entries(r.mounts)) { m.updateWorldMatrix(true, false); const e = m.matrixWorld.elements; if (!e.every(Number.isFinite)) { nan = true; console.log('  NaN mount', k); } }
  return { meshes, draws, tris: Math.round(tris), nan, own, size: s.toArray().map(v => Math.round(v)), minZ: Math.round(b.min.z), maxZ: Math.round(b.max.z) };
}
const row = (label, it) => {
  const s = stats(it), over = s.meshes > 16 || s.tris > 2200;
  if (s.nan || over) bad++;
  console.log(`${s.nan ? 'NaN ' : over ? 'OVER' : 'ok  '} ${label.padEnd(30)} meshes ${String(s.meshes).padStart(2)} (pickable ${s.own}) · tris ${String(s.tris).padStart(5)} · size ${s.size.join(' × ')} · z ${s.minZ}…${s.maxZ}`);
};
for (const t of types) {
  const T = TYPES[t], fs = [...T.size, ...T.motion, ...(T.feed || []), ...(T.insp || [])];
  row(`${t} (defaults)`, newItem(t));
  // the smallest values, every option of each select, and odd values (0, negative, huge, a string of a number)
  const mins = Object.fromEntries(fs.filter(f => f.min != null).map(f => [f.k, f.min]));
  row(`${t} (minimums)`, newItem(t, { p: mins }));
  for (const f of fs.filter(f => f.opts)) for (const [v] of f.opts) row(`${t} ${f.k}=${v}`, newItem(t, { p: { ...mins, [f.k]: v } }));
  const odd = Object.fromEntries(fs.filter(f => !f.opts && !f.color).map(f => [f.k, -5]));
  row(`${t} (negative)`, newItem(t, { p: odd }));
  row(`${t} (huge)`, newItem(t, { p: Object.fromEntries(Object.keys(odd).map(k => [k, 6000])) }));
  row(`${t} (odd options)`, newItem(t, { p: Object.fromEntries(fs.filter(f => f.opts).map(f => [f.k, 'xyz'])) }));
}
for (const p of PRESETS.filter(p => types.includes(p.type))) row(`preset ${p.id}`, newItem(p.type, { p: p.p, color: p.color }));
console.log(bad ? `\n${bad} over budget or NaN` : '\nall within budget, no NaN');
process.exit(bad ? 1 : 0);
