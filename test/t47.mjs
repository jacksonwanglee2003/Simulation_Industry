// Agent C (tester), round 7, engine level: every new type (14 mechanical, camera, light) builds for every option of
// its selects and for min / zero / negative / huge numbers without throwing or NaN, within the low-GPU budget
// (≤ 15 meshes, ≤ 2000 triangles); 50 copies of a preset share their materials (no material per item, except a
// camera's flashing field of view); removing a component disposes every geometry it made (add / remove 100 times:
// nothing left in the scene, the world's maps empty); a camera's inspection does not depend on a lens left over from
// another kind (smart camera with lens 'tele').
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { PRESETS, TYPES, newItem } from '../src/equipment/catalog.js';
import { BUILD } from '../src/equipment/builders/index.js';
import { inspect, opticsCalc } from '../src/simulation/vision.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
const J = x => JSON.stringify(x);

const NEW = ['profile', 'angle', 'foot', 'caster', 'fence', 'guide', 'screw', 'servo', 'coupling', 'bearing', 'belt', 'aircyl', 'gripper', 'cup', 'camera', 'light'];
const fields = t => [...TYPES[t].size, ...TYPES[t].motion, ...(TYPES[t].feed || []), ...(TYPES[t].insp || [])];
function stats(it) {
  const r = BUILD[it.type](it); let meshes = 0, tris = 0, nan = false;
  r.g.updateMatrixWorld(true);
  r.g.traverse(o => {
    if (!(o.isMesh || o.isLineSegments || o.isLine)) return;
    meshes++; const g = o.geometry;
    if (o.isMesh) tris += (o.isInstancedMesh ? o.count : 1) * (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const v of g.attributes.position.array) if (!Number.isFinite(v)) { nan = true; break; }
    if (!o.matrixWorld.elements.every(Number.isFinite)) nan = true;
  });
  const box = new THREE.Box3().setFromObject(r.g);
  if (![box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(Number.isFinite)) nan = true;
  return { meshes, tris: Math.round(tris), nan, r };
}

// ======== every option and odd numbers
{
  const bad = [], over = [];
  let n = 0;
  for (const t of NEW) {
    const kinds = t === 'camera' || t === 'light' ? fields(t).find(f => f.k === 'kind').opts.map(o => o[0]) : [undefined];
    for (const kind of kinds) {
      const base = kind ? { kind, ...(t === 'camera' ? { trig: 'off' } : {}) } : {};
      const variants = [{}];
      for (const f of fields(t)) {
        if (f.k === 'kind' || f.color) continue;
        if (f.opts) for (const [v] of f.opts) variants.push({ [f.k]: v });
        else for (const v of [f.min ?? 0, 0, -1000, 1e6, 0.001]) variants.push({ [f.k]: v });
      }
      for (const v of variants) {
        n++;
        const it = newItem(t, { p: { ...base, ...v } });
        let s; try { s = stats(it); } catch (e) { bad.push(`${t}${kind ? '/' + kind : ''} ${J(v)}: throws ${e.message}`); continue; }
        if (s.nan) bad.push(`${t}${kind ? '/' + kind : ''} ${J(v)}: NaN`);
        if (s.meshes > 15 || s.tris > 2000) over.push(`${t}${kind ? '/' + kind : ''} ${J(v)}: ${s.meshes} meshes, ${s.tris} tris`);
      }
    }
  }
  ok(!bad.length, `${n} builds of the new types (every select option, min / 0 / −1000 / 10⁶ / 0.001 for each number, every camera and light kind): no throw, no NaN · ${bad.slice(0, 8).join(' | ')}${bad.length > 8 ? ` … (${bad.length})` : ''}`);
  ok(!over.length, `and within the budget (≤ 15 meshes, ≤ 2000 triangles) · ${over.slice(0, 8).join(' | ')}${over.length > 8 ? ` … (${over.length})` : ''}`);
}

// ======== 50 copies of each preset share their materials
{
  const bad = [];
  for (const p of PRESETS.filter(p => NEW.includes(p.type))) {
    const mats = new Set(), one = new Set();
    for (let i = 0; i < 50; i++) {
      const it = newItem(p.type, { ...p, p: { ...(p.p || {}) } });
      const r = BUILD[p.type](it);
      r.g.traverse(o => { if (!o.material) return; for (const m of [].concat(o.material)) { if (p.type === 'camera' && (m.isLineBasicMaterial || m.isMeshBasicMaterial)) continue; mats.add(m); if (i === 0) one.add(m); } });
    }
    if (mats.size !== one.size) bad.push(`${p.id}: ${one.size} materials for one, ${mats.size} for 50`);
  }
  ok(!bad.length, 'every new preset: 50 copies use the same materials as one (shared M() cache; a camera\'s field-of-view materials aside) · ' + bad.join(' | '));
  // the fence's mesh texture is one texture for every fence
  const tex = new Set(); for (let i = 0; i < 20; i++) BUILD.fence(newItem('fence', { p: { W: 500 + i * 10 } })).g.traverse(o => { if (o.material && o.material.alphaMap) tex.add(o.material.alphaMap); });
  ok(tex.size === 1, 'the fence mesh texture is shared by every fence (' + tex.size + ')');
}

// ======== remove disposes every geometry; add / remove 100 times leaves nothing behind
{
  const disposed = new WeakSet(), orig = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function () { disposed.add(this); return orig.call(this); };
  const w = new World(new THREE.Scene());
  const base = newItem('base'); base.fixed = 1; w.doc = { items: [base], mates: [] }; w.rebuild();
  const kids0 = w.root.children.length;
  const leak = [];
  for (let k = 0; k < 100; k++) {
    const p = PRESETS.filter(p => NEW.includes(p.type))[k % PRESETS.filter(p => NEW.includes(p.type)).length];
    const it = newItem(p.type, { ...p, p: { ...(p.p || {}) } });
    w.doc.items.push(it);
    const r = w.build(it); w.root.add(r.g); w.place(it);
    const geos = []; r.g.traverse(o => { if (o.geometry) geos.push(o.geometry); });
    w.removeItem(it);
    const left = geos.filter(g => !disposed.has(g));
    if (left.length) leak.push(`${p.id}: ${left.length} of ${geos.length}`);
  }
  THREE.BufferGeometry.prototype.dispose = orig;
  ok(!leak.length, 'removing a new component disposes every geometry of its model · ' + leak.slice(0, 6).join(' | '));
  ok(w.root.children.length === kids0 && w.rt.size === 1 && w.doc.items.length === 1, `after 100 adds and removes the scene and the world's maps hold only the base (${w.root.children.length} groups, ${w.rt.size} runtime entries)`);
}

// ======== a camera's inspection is the one of its kind: a smart camera with a lens left at 'tele' sees with perspective
{
  const w = new World(new THREE.Scene());
  const prod = newItem('product'); prod.pos = [30, 0, 0]; // a box off the centre, its top 250 mm from the lens: perspective shows its edge at 90 · 300 / 250 = 108 > 100 (not whole), a telecentric lens at 90 (whole)
  const mk = p => { const c = newItem('camera', { p: { fw: 200, fh: 150, wd: 300, dof: 200, ...p } }); c.pos = [0, 0, 80 + 250 + 100]; return c; };
  const res = p => { const c = mk(p); w.doc = { items: [prod, c], mates: [] }; w.rebuild(); return J(inspect(w, c).products.map(e => [e.full, e.focus])) + J(opticsCalc(c.p)); };
  const fa = res({ kind: 'smart', lens: 'fa' }), left = res({ kind: 'smart', lens: 'tele' }), tel = res({ kind: 'area', lens: 'tele' }), afa = res({ kind: 'area', lens: 'fa' });
  ok(tel.startsWith('[[true') && afa.startsWith('[[false'), `the set-up tells the lenses apart: an area camera with a telecentric lens sees the box whole (${tel.slice(0, 14)}), with an FA lens not (${afa.slice(0, 15)})`);
  ok(fa === left, `a smart camera inspects and computes its optics as a smart camera whatever its (hidden) lens is: lens fa ${fa} · lens tele ${left}`);
  const lfa = J(opticsCalc({ ...newItem('camera').p, kind: 'line', lens: 'fa' })), ltel = J(opticsCalc({ ...newItem('camera').p, kind: 'line', lens: 'tele' }));
  ok(lfa === ltel, 'a line-scan camera\'s optics do not depend on the lens either');
}
