// Assembly core on the OpenCascade kernel: part sources (a part's features or a STEP file) built into
// bodies, keys made from their content, the 'cad' item's mesh with its B-rep face table, faces picked
// as mate planes and axes, and a STEP assembly with named, placed components.
import { kernel } from './lib/kernel.mjs';
import * as K from '../src/cad/sketch.js';
import { makeOps } from '../src/cad/ops.js';
import { MESH, WANT, bodyOf, srcKey } from '../src/cad/registry.js';
import { buildCad, cadFeat } from '../src/equipment/builders/cad.js';
import { fixDef, fixItem, newItem } from '../src/equipment/catalog.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const k = await kernel(), O = makeOps(k);

const sk = K.newSketch(); K.addRect(sk, [0, 0], [100, 60]); K.addCircle(sk, [50, 30], 10);
const plate = { kind: 'part', name: 'Plate', file: 'plate.part.json', feats: [{ id: 'F1', t: 'sketch', plane: 'XY', sk }, { id: 'F2', t: 'extrude', sketch: 'F1', end: 'blind', d: 20 }] };
const vPlate = 100 * 60 * 20 - Math.PI * 100 * 20;

// keys
ok(srcKey(plate) === srcKey({ ...plate, name: 'Other name', file: 'x.part.json' }), 'a source\'s key depends on what it is made of, not on its name or file');
ok(srcKey(plate) !== srcKey({ ...plate, feats: [plate.feats[0], { ...plate.feats[1], d: 21 }] }), 'a changed feature makes another key');

// bodies of a part source
let r = O.srcBodies({ src: plate });
ok(r.bodies.length === 1 && r.bodies[0].name === 'Plate' && near(r.bodies[0].volume, vPlate), 'a part source has one body, named after the part, with its volume');
ok(near(r.bodies[0].bbox[1][0], 100) && near(r.bodies[0].bbox[1][2], 20) && r.bodies[0].mesh.faces.length === 7, 'its box is 100 × 60 × 20 and its mesh has 7 B-rep faces');
let err = ''; try { O.srcBodies({ src: { kind: 'part', name: 'Empty', feats: [] } }); } catch (e) { err = e.message; }
ok(/Empty has no solid body/.test(err), 'a part with no solid is refused with its name');
err = ''; try { O.srcBodies({ src: { kind: 'mesh' } }); } catch (e) { err = e.message; }
ok(/Unknown part source/.test(err), 'an unknown kind of source is refused');

// the 'cad' item: placeholder first, then the kernel's mesh
const key = srcKey(plate), it = newItem('cad', { name: 'Plate', src: key, body: 0 });
ok(it.type === 'cad' && it.src === key && it.body === 0, 'newItem makes a cad item naming its source and body');
let b = buildCad(it);
ok(b.g.children.length === 1 && b.g.children[0].userData.pending && WANT.has(key), 'before its mesh is built it draws a placeholder and asks for the source');
MESH.set(key, { bodies: r.bodies }); WANT.clear();
ok(bodyOf(key, 0) === r.bodies[0] && bodyOf(key, 3) === null && !WANT.size, 'once built, the registry gives the body, and a missing body index gives none');
b = buildCad(it);
const m = b.g.children.find(o => o.isMesh), ln = b.g.children.find(o => o.isLineSegments);
ok(m && m.userData.cad && m.userData.cad.faces.length === 7 && m.geometry.index.count === r.bodies[0].mesh.idx.length, 'it draws the kernel\'s mesh with the face table on it');
ok(ln && ln.userData.nopick && ln.geometry.attributes.position.count > 0, 'and the part\'s edges as lines that mates do not pick');

// faces under a hit become mate features
const G = m.userData.cad.groups, faces = m.userData.cad.faces;
const hitOn = test => { for (let g = 0; g < G.length; g += 3) if (test(faces[G[g + 2]])) return { faceIndex: G[g] / 3 + 1 }; return null; };
const top = cadFeat(m, hitOn(f => f.k === 'plane' && f.n[2] > 0.9)), hole = cadFeat(m, hitOn(f => f.k === 'axis'));
ok(top && top.k === 'plane' && near(top.p[2], 20) && near(top.n[2], 1), 'a hit on the top face gives a plane at z = 20, pointing up');
ok(hole && hole.k === 'axis' && near(hole.p[0], 50) && near(hole.p[1], 30) && near(Math.abs(hole.n[2]), 1), 'a hit in the hole gives its axis through (50, 30)');
ok(cadFeat(m, { faceIndex: null }) === null && cadFeat(m, { faceIndex: 1e9 }) === null, 'no face, no feature');

// items and component definitions keep cad parts
const fx = fixItem({ ...it, body: '2', src: 7 });
ok(fx && fx.src === '7' && fx.body === 2, 'fixItem keeps a cad item\'s source and body');
ok(fixDef({ items: [it, { type: 'conveyor' }] }).items.length === 1, 'a component definition keeps its cad parts');

// a STEP assembly: placed, named components; and a multi-body STEP comes back as bodies
const pk = K.newSketch(); K.addCircle(pk, [0, 0], 10);
const pin = { kind: 'part', name: 'Pin', feats: [{ id: 'F1', t: 'sketch', plane: 'XY', sk: pk }, { id: 'F2', t: 'extrude', sketch: 'F1', end: 'blind', d: 60 }] };
const srcs = { P: plate, Q: pin }, I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], T = [1, 0, 0, 50, 0, 1, 0, 30, 0, 0, 1, 0];
const s = O.asmStep({ title: 'Fixture', parts: [{ src: 'P', body: 0, m: I, name: 'Plate-1', color: [0.8, 0.2, 0.1] }, { src: 'Q', body: 0, m: T, name: 'Pin-1' }, { src: 'Q', body: 0, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 100], name: 'Pin-2' }], srcs });
ok(s.count === 3 && /ISO-10303-21/.test(s.text), 'asmStep writes one STEP file with 3 components');
const doc = k.importXCAFFromSTEP(s.text), root = doc.getRoots()[0], kids = doc.getChildren(root);
ok(doc.getLabelInfo(root).name === 'Fixture' && doc.getLabelInfo(root).isAssembly, 'the STEP root is an assembly named after the title');
ok(kids.map(c => doc.getLabelInfo(c).name).join() === 'Plate-1,Pin-1,Pin-2', 'its components keep their names');
ok(near(doc.getLocation(kids[1])[3], 50) && near(doc.getLocation(kids[1])[7], 30) && near(doc.getLocation(kids[2])[11], 100), 'and their placements');
doc.close();
r = O.srcBodies({ src: { kind: 'step', name: 'Fixture', text: s.text } });
ok(r.bodies.length === 3 && r.bodies.map(x => x.name).join() === 'Fixture 1,Fixture 2,Fixture 3', 'a STEP with 3 bodies gives 3 bodies, numbered');
ok(r.bodies.some(x => near(x.volume, vPlate)) && r.bodies.filter(x => near(x.volume, Math.PI * 100 * 60)).length === 2, 'with the plate\'s and the pins\' volumes');
for (const [bad, why] of [[{ parts: [] }, /no parts/], [{ parts: [{ src: 'P', body: 4, m: I, name: 'X' }], srcs }, /X refers to a body/], [{ parts: [{ src: 'P', body: 0, m: [1, 2], name: 'Y' }], srcs }, /Y has no valid placement/]]) {
  err = ''; try { O.asmStep(bad); } catch (e) { err = e.message; }
  ok(why.test(err), 'asmStep refuses: ' + err);
}
