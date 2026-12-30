// Makes test/fixtures/r9-base-58f85d0.json, the golden numbers test/ui198.mjs compares with: the build of 58f85d0
// (before round 9) opens the same documents and records gets, events, CSV, poses and equipment, and the servo presets'
// meshes. Run from the repo root:
//   mkdir -p .r9base/dist && git show 58f85d0:dist/mo-phong-he-thong-3d.html > .r9base/dist/mo-phong-he-thong-3d.html
//   (cd .r9base && node ../test/lib/r9-base-gen.mjs) && rm -r .r9base
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { simPage } from './sim-page.mjs';
import { demoDoc } from '../../src/equipment/sample-line.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const P = await simPage(), { sim, S, A } = P;
const r6 = x => Math.round(x * 1e6) / 1e6;
const hand = { version: 1, title: 'old hand-made', logic: [], mates: [], items: [
  { id: 'c1', type: 'conveyor', name: 'C1', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 2500, W: 300, v: 180, feed: 1.7, end: 'stop' } },
  { id: 'c2', type: 'conveyor', name: 'C2', pos: [2250, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 2000, W: 300, v: 260, end: 'remove', style: 'roller', W: 400 } },
  { id: 'e1', type: 'sensor', name: 'E1', pos: [600, 0, 0], rot: [0, 0, 0], parent: { id: 'c2', mount: 'belt' }, p: { L: 450, h: 40 } },
  { id: 'ax', type: 'linear', name: 'AX', pos: [0, 1500, 0], rot: [0, 0, 0], parent: null, p: { L: 900, mode: 'recip', A: -300, B: 300, v: 300, acc: 1500, dA: 0.4, dB: 0.7 } },
  { id: 'az', type: 'linear', name: 'AZ', pos: [0, 2500, 0], rot: [0, 0, 0], parent: null, p: { orient: 'v', L: 500, mode: 'recip', A: -100, B: 100, v: 120 } },
  { id: 'rt', type: 'rotary', name: 'RT', pos: [-1500, 1500, 0], rot: [0, 0, 0], parent: null, p: { mode: 'index', w: 120, step: 60, dwell: 0.8, out: 0 } },
  { id: 'ro', type: 'rotary', name: 'RO', pos: [-1500, 3000, 0], rot: [0, 0, 0], parent: null, p: { mode: 'osc', w: 45, A: 0, B: 120, dwell: 0.5 } },
  { id: 'sv', type: 'servo', name: 'SV', pos: [0, 0, 0], rot: [0, 0, 90], parent: { id: 'ax', mount: 'car' }, p: { F: 60, gb: 'pl', ratio: 20 } },
  { id: 'sv2', type: 'servo', name: 'SV2', pos: [-600, -500, 0], rot: [0, 0, 0], parent: { id: 'c1', mount: 'belt' }, p: { F: 80, gb: 'none' } },
  { id: 'b', type: 'base', name: 'B', pos: [3000, 3000, 0], rot: [0, 0, 0], parent: null, p: {} },
  { id: 'sv3', type: 'servo', name: 'SV3', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'b', mount: 'top' }, p: { F: 130, gb: 'pl', ratio: 5 } },
  { id: 'pr', type: 'product', name: 'P1', pos: [-900, 0, 0], rot: [0, 0, 0], parent: { id: 'c1', mount: 'belt' }, p: { L: 150, W: 100, H: 80 } },
  { id: 'pt', type: 'product', name: 'P2', pos: [0, 150, 0], rot: [0, 0, 0], parent: { id: 'rt', mount: 'plate' }, p: { L: 80, W: 80, H: 60 } },
] };
const sample = JSON.parse(JSON.stringify(demoDoc()));
const docs = { hand, sample };
for (const f of ['line-78bd44d.json', 'line-94aa5b9.json']) docs[f] = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures', f), 'utf8'));
const out = { built: '58f85d0', docs: { hand, sample }, runs: {}, servo: {} };
for (const [n, doc] of Object.entries(docs)) {
  const r = await sim.app.loadDocument(JSON.parse(JSON.stringify(doc)));
  const gets = Object.fromEntries(S.doc.items.map(i => [i.id, sim.line.get(i.id)]));
  const at = {};
  for (const t of [3.7, 11.3, 20]) { sim.run.advance(t - A.world.t); at[t] = { poses: sim.run.poses().map(p => [p.id, p.pos.map(r6), p.rot.map(r6)]), eq: sim.run.equipment() }; }
  out.runs[n] = { defaulted: r.defaulted, gets, events: sim.run.events(), at, csv: sim.run.exportCsv().text };
  sim.run.reset();
}
sim.app.new({ title: 'servo' });
for (const id of ['servo400', 'servo750', 'servoGb']) {
  const it = sim.line.add({ preset: id, pos: [120, -340, 25], rot: [0, 0, 33] });
  const g = A.world.rt.get(it.id).g; g.updateMatrixWorld(true);
  const meshes = []; g.traverse(o => { if (o.isMesh) meshes.push([o.geometry.type, o.geometry.attributes.position.count, o.isInstancedMesh ? o.count : 1, o.material.color ? o.material.color.getHexString() : '', o.matrixWorld.elements.map(r6)]); });
  out.servo[id] = { own: A.world.rt.get(it.id).own.length, meshes };
}
const dst = path.join(root, 'test/fixtures/r9-base-58f85d0.json');
fs.writeFileSync(dst, JSON.stringify(out));
console.log('written', Object.keys(out.runs), Object.keys(out.servo), fs.statSync(dst).size, P.errs);
P.end();
