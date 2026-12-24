// Assembly round 2 core on Node: Interference Detection on the kernel (overlapping, touching and apart
// parts, a STEP assembly's parts in their own coordinates), Export STEP of a reused STEP part placed once
// (the placement applied once), sub-assembly helpers (active mates of rigid and flexible sub-assemblies,
// suppressed mates and components, files cleaned).
import * as THREE from 'three';
import { kernel } from './lib/kernel.mjs';
import { gearbox } from './lib/step-fixtures.mjs';
import { makeOps } from '../src/cad/ops.js';
import { activeMates, fixSubs, flexFor, idleMates, poseM, takeLocks } from '../src/mates/sub.js';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const k = await kernel(), O = makeOps(k), GB = await gearbox(k);
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

// ---- Interference Detection
const box = (x, y, z) => ({ kind: 'step', name: 'b', text: (() => { const t = k.exportStep(k.makeBox(x, y, z)); k.releaseAll(); return t; })() });
const srcs = { base: box(100, 100, 20), cube: box(40, 40, 40) };
let r = O.interfere({ srcs, parts: [{ src: 'base', m: T(0, 0, 0) }, { src: 'cube', m: T(80, 0, 0) }, { src: 'cube', m: T(100, 50, 0) }, { src: 'cube', m: T(300, 0, 0) }, { src: 'cube', m: T(0, 0, 20) }] });
ok(r.pairs.length === 1 && r.pairs[0].i === 0 && r.pairs[0].j === 1 && Math.abs(r.pairs[0].vol - 20 * 40 * 20) < 1e-3, 'one interference: the cube cutting 20 × 40 × 20 into the base (16000 mm³) · ' + JSON.stringify(r.pairs.map(p => [p.i, p.j, +p.vol.toFixed(3)])));
ok(r.pairs[0].mesh && r.pairs[0].mesh.pos.length >= 9 && r.pairs[0].box && Math.abs(r.pairs[0].box[0][0] - 80) < 0.01 && Math.abs(r.pairs[0].box[1][0] - 100) < 0.01, 'with a mesh and the box of the shared volume (x 80 to 100)');
ok(!r.pairs.some(p => p.j === 2 || p.j === 4), 'parts that only touch (a side, the top) do not interfere');
// a STEP assembly's parts by index in their own coordinates (the same bodies the app shows)
const gsrc = { kind: 'step', xcaf: 1, name: 'gearbox', text: GB }, B = O.srcBodies({ src: gsrc });
const iShaft = B.inst.find(i => i.name === 'Shaft A'), iBase = B.inst.find(i => i.name === 'Base');
r = O.interfere({ srcs: { g: gsrc }, parts: [{ src: 'g', body: iBase.body, m: iBase.m }, { src: 'g', body: iShaft.body, m: iShaft.m.map((v, i) => i === 11 ? v - 5 : v) }] });
ok(r.pairs.length === 1 && Math.abs(r.pairs[0].vol - Math.PI * 25 * 5) < 0.5, 'a STEP part (Shaft A) pushed 5 mm into the STEP base: Ø10 × 5 = 392.7 mm³ · ' + (r.pairs[0] ? r.pairs[0].vol.toFixed(2) : '-'));

// ---- Export STEP: a reused part of a STEP assembly exported where it stands, then read back
const out = O.asmStep({ parts: B.inst.map(i => ({ src: 'g', body: i.body, m: i.m, name: i.name })), srcs: { g: gsrc } });
const B2 = O.srcBodies({ src: { kind: 'step', xcaf: 1, name: 'out', text: out.text } });
const pos = b => { const x = b.inst; return x.map(i => i.name + ':' + [3, 7, 11].map(j => Math.round(i.m[j] * 1000) / 1000).join()).sort().join(' '); };
ok(pos(B2) === pos(B), 'gearbox.step exported part by part (the shaft used twice) comes back with every part where it was · ' + pos(B2));

// ---- sub-assemblies on plain documents
const F = id => ({ id, mi: 0, k: 'plane', p: [0, 0, 0], n: [0, 0, 1] });
const it = (id, x, sub) => ({ id, type: 'cad', name: id, pos: [x, 0, 0], rot: [0, 0, 30], ...(sub ? { sub } : {}) });
const doc = { items: [it('a', 0, 's1'), it('b', 50, 's1'), it('c', 100, 's1'), it('d', 200)], mates: [{ id: 'm1', t: 'coin', s: 1, a: F('a'), b: F('b') }, { id: 'm2', t: 'coin', s: 1, a: F('c'), b: F('d') }, { id: 'm3', t: 'para', s: 1, a: F('b'), b: F('d'), sup: 1 }], subs: [{ id: 's1', name: 'S', flex: 0 }] };
takeLocks(doc, doc.subs[0]);
let am = activeMates(doc);
ok(am.map(m => m.id).join() === 'm2,L~s1~b,L~s1~c', 'rigid: its own mate (m1) out, the suppressed mate out, one Lock per component to its anchor · ' + am.map(m => m.id).join());
const L = am.find(m => m.id === 'L~s1~b'), rel = new THREE.Matrix4().fromArray(L.rel), want = poseM(doc.items[0]).multiply(rel), got = poseM(doc.items[1]);
ok(want.elements.every((v, i) => Math.abs(v - got.elements[i]) < 1e-9), 'the Lock holds b where it stands relative to a');
ok(JSON.stringify(idleMates(doc)) === '{"m1":"rigid","m3":"sup"}', 'idle mates: m1 inside the rigid sub-assembly, m3 suppressed');
doc.subs[0].flex = 1;
ok(activeMates(doc).map(m => m.id).join() === 'm1,m2', 'flexible: its own mates solved in the assembly, no Locks');
doc.items[3].sup = 1;
ok(activeMates(doc).map(m => m.id).join() === 'm1', 'a suppressed component takes its mates out');
doc.subs[0].flex = 0;
ok(flexFor(doc, { t: 'coin', a: F('a'), b: F('c') }) === 'S' && doc.subs[0].flex === 1, 'a new mate between two components of the rigid sub-assembly makes it flexible');
const items = [{ id: 'a', sub: 's1' }, { id: 'x', sub: 'gone' }];
const fs = fixSubs([{ id: 's1', name: 'S', flex: 0, locks: { a: new Array(16).fill(0), zz: new Array(16).fill(0), b: [1] } }, { id: 's9', name: 'empty' }], items);
ok(fs.length === 1 && Object.keys(fs[0].locks).join() === 'a' && !items[1].sub, 'files: sub-assemblies without components dropped, locks only for their components, dangling links cleared');
// the anchor of a rigid sub-assembly deleted: the others are still held to each other
const doc2 = { items: [it('a', 0, 's1'), it('b', 50, 's1'), it('c', 100, 's1')], mates: [], subs: [{ id: 's1', name: 'S', flex: 0 }] };
takeLocks(doc2, doc2.subs[0]);
ok(doc2.subs[0].anchor === 'a', 'the locks remember their anchor');
doc2.items.shift();
const am2 = activeMates(doc2), L2 = am2[0];
const w2 = poseM(doc2.items[0]).multiply(new THREE.Matrix4().fromArray(L2.rel)), g2 = poseM(doc2.items[1]);
ok(am2.length === 1 && L2.b.id === 'b' && L2.a.id === 'c' && w2.elements.every((v, i) => Math.abs(v - g2.elements[i]) < 1e-9), 'anchor deleted: b holds c where it stands, through the two locks');
// Export STEP with a sub-assembly: a nested assembly in the file, every part named and in place
const parts3 = B.inst.map(i => ({ src: 'g', body: i.body, m: i.m, name: i.name, ...(['Pinion', 'Wheel', 'Shaft A'].includes(i.name) ? { grp: 'Gears' } : {}) }));
const out3 = O.asmStep({ parts: parts3, srcs: { g: gsrc } });
const B3 = O.srcBodies({ src: { kind: 'step', xcaf: 1, name: 'out3', text: out3.text } });
ok(pos(B3) === pos(B) && /Gears/.test(out3.text), 'Export STEP with a sub-assembly (grp): written as a nested assembly named Gears, every part named and in place · ' + pos(B3));
