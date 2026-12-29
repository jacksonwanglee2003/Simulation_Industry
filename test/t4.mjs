// v4 look: detail meshes must not change the pickable meshes that mates refer to by index.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { PRESETS, TYPES, newItem, fixItem } from '../src/equipment/catalog.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { World as OldWorld, newItem as oldNew, TYPES as OLD_TYPES } from './old/model.js';
import { solveMates } from '../src/mates/solver.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sig = m => { const p = m.geometry.parameters; return m.geometry.type + ':' + Object.values(p).map(v => typeof v === 'number' ? Math.round(v * 100) / 100 : v).join(',') + ':' + m.userData.grp; };
// types the old model did not have (photo eye, reject pusher) have nothing to compare with
// Cameras and lights (r7) got kinds and lighter models: the old files (type defaults) are compared, by what a mate reads
// of each pickable mesh (its place and size in the component, and whether it has an axis: the old ring light's torus is now a lathe
// turned about its local Z, which keeps that axis); their new presets have parameters the old model did not have.
const VIS = ['camera', 'light'];
const box3 = m => { const g = m.geometry; g.computeBoundingBox(); m.updateMatrix(); const b = g.boundingBox.clone().applyMatrix4(m.matrix), r = v => v.toArray().map(x => Math.round(x * 10) / 10).join(','); return r(b.getCenter(new THREE.Vector3())) + '|' + r(b.getSize(new THREE.Vector3())); };
const vsig = m => (m.geometry.type === 'TorusGeometry' || m.userData.axisZ ? 'axisZ' : m.geometry.type) + ':' + box3(m) + ':' + m.userData.grp;
const variants = [...PRESETS.filter(p => OLD_TYPES[p.type] && !VIS.includes(p.type)).map(p => [p.type, { p: p.p }]), ...VIS.map(t => [t, {}]), ['conveyor', { p: { L: 400, dir: -1 } }], ['base', { p: { H: 150 } }], ['linear', { p: { orient: 'v', Lc: 60 } }]];
for (const [type, o] of variants) {
  const a = new World(); a.doc = { items: [newItem(type, o)] }; a.rebuild();
  const b = new OldWorld(); b.doc = { items: [oldNew(type, o)] }; b.rebuild();
  const ra = [...a.rt.values()][0], rb = [...b.rt.values()][0];
  ok(ra.own.length === rb.own.length, `${type} ${JSON.stringify(o.p || {})}: ${ra.own.length} pickable meshes as before`);
  const sg = VIS.includes(type) ? vsig : sig;
  const same = ra.own.every((m, i) => sg(m) === sg(rb.own[i]));
  if (!same) console.log(type, ra.own.map(sg), rb.own.map(sg));
  ok(same, `${type}: each pickable mesh keeps its shape, size and group`);
  let deco = 0; ra.g.traverse(x => { if (x.isMesh && x.userData.deco) deco++; });
  if (type !== 'arm') ok(deco > 0, `${type}: ${deco} detail meshes added`);
  ra.g.traverse(x => { if (x.isMesh && x.userData.deco && ra.own.includes(x)) ok(false, 'detail mesh in pickable list'); });
}
// old default colours move to the new palette; custom colours stay
ok(fixItem({ type: 'linear', id: 'a', color: '#2f6fd1' }).color === TYPES.linear.color, 'old blue carriage colour migrates');
ok(fixItem({ type: 'linear', id: 'a', color: '#123456' }).color === '#123456', 'custom colour is kept');
ok(fixItem({ type: 'conveyor', id: 'a', color: '#9aa4ae', p: { fColor: '#e8833a' } }).p.fColor === '#b98b5e', 'old feeder product colour migrates');
// demo mates still solve with the new models
const w = new World(new THREE.Scene()); w.doc = demoDoc(); w.rebuild();
const res = solveMates(w, w.doc);
ok(Object.values(res).every(r => !r || !r.err), 'demo mates solve: ' + JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v && (v.err || 'ok')]))));
