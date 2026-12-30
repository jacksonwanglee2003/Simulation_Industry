// Round 10 compatibility (agent C): the documents and the recording that test/fixtures/r10-base-b2fefd2.json holds
// for b2fefd2 (the build before round 10) and that ui207 / t60 repeat on the current build:
// - lines without a program (a hand-made old file with Line Logic rules, an old air cylinder / gripper / cup line
//   with a reed switch on the cylinder, the sample line, the two fixture lines): the saved document after opening,
//   the events of 20 s, poses and run.equipment() at 3.7 / 11.3 / 20 s, the CSV;
// - the models of the air cylinder, gripper and cup at rest (mesh count, world bounding box) for every style / size and
//   the Extended / Retracted, Open / Closed settings.
// Make the fixture from the repo root (b2fefd2 has the built HTML committed):
//   mkdir -p .r10base/dist && git show b2fefd2:dist/mo-phong-he-thong-3d.html > .r10base/dist/mo-phong-he-thong-3d.html
//   (cd .r10base && node ../test/lib/r10-base.mjs) && rm -r .r10base
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const r6 = x => Math.round(x * 1e6) / 1e6;

// an old line (no program) using every equipment the round touched, with rules on them
export const ACT_DOC = {
  version: 1, title: 'old actuators', mates: [],
  logic: [
    { id: 'r1', on: true, when: { type: 'sensor', id: 'pe', edge: 'on' }, then: [{ do: 'conveyor', id: 'cv', run: false }, { do: 'pusher', id: 'pu' }, { do: 'wait', s: 1.2 }, { do: 'conveyor', id: 'cv', run: true }] },
    { id: 'r2', on: true, when: { type: 'timer', every: 2 }, then: [{ do: 'rotary', id: 'rt' }, { do: 'axis', id: 'ax', to: 'B' }, { do: 'wait', s: 1 }, { do: 'axis', id: 'ax', to: 'A' }] },
    { id: 'r3', on: true, when: { type: 'timer', every: 3, start: 1 }, then: [{ do: 'camera', id: 'cam' }] },
  ],
  items: [
    { id: 'cv', type: 'conveyor', name: 'CV', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 2000, W: 300, v: 200, feed: 2.5, end: 'remove' } },
    { id: 'pe', type: 'sensor', name: 'PE', pos: [200, 0, 0], rot: [0, 0, 0], parent: { id: 'cv', mount: 'belt' }, p: { kind: 'diffuse' } },
    { id: 'pu', type: 'pusher', name: 'PU', pos: [200, -200, 0], rot: [0, 0, 0], parent: { id: 'cv', mount: 'belt' }, p: { S: 250 } },
    { id: 'rt', type: 'rotary', name: 'RT', pos: [0, 1500, 0], rot: [0, 0, 0], parent: null, p: { mode: 'trig', step: 60 } },
    { id: 'pt', type: 'product', name: 'P', pos: [0, 150, 0], rot: [0, 0, 0], parent: { id: 'rt', mount: 'plate' }, p: { L: 80, W: 80, H: 60 } },
    { id: 'ax', type: 'linear', name: 'AX', pos: [1500, 1500, 0], rot: [0, 0, 0], parent: null, p: { mode: 'trig', L: 900, A: -300, B: 300 } },
    { id: 'cam', type: 'camera', name: 'CAM', pos: [600, 0, 900], rot: [0, 0, 0], parent: null, p: { trig: 'logic' } },
    { id: 'b1', type: 'base', name: 'B1', pos: [-1500, -1500, 0], rot: [0, 0, 0], parent: null, p: {} },
    { id: 'cy1', type: 'aircyl', name: 'CY1', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'b1', mount: 'top' }, p: { style: 'iso', bore: 50, S: 200, ext: 1 } },
    { id: 'cy2', type: 'aircyl', name: 'CY2', pos: [0, 300, 0], rot: [0, 90, 0], parent: { id: 'b1', mount: 'top' }, p: { style: 'compact', bore: 32, S: 50, ext: 0 } },
    { id: 'rs', type: 'sensor', name: 'RS', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'cy1', mount: 'body' }, p: { kind: 'cylsw', at: 'B', tol: 3 } },
    { id: 'rs2', type: 'sensor', name: 'RS2', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'cy2', mount: 'body' }, p: { kind: 'cylsw', at: 'A', tol: 3 } },
    { id: 'gr', type: 'gripper', name: 'GR', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'cy1', mount: 'top' }, p: { bore: 16, Lf: 30, open: 1 } },
    { id: 'gr2', type: 'gripper', name: 'GR2', pos: [400, 0, 300], rot: [0, 0, 0], parent: { id: 'b1', mount: 'top' }, p: { bore: 25, Lf: 50, open: 0 } },
    { id: 'vc', type: 'cup', name: 'VC', pos: [-400, 0, 300], rot: [0, 0, 0], parent: { id: 'b1', mount: 'top' }, p: { D: 40, style: 'bellows', hl: 60 } },
    { id: 'pr', type: 'product', name: 'PR', pos: [400, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 30, W: 30, H: 30 } },
  ],
};

// the model variants recorded at rest
export const MODELS = [
  ...[['iso', 32], ['iso', 50], ['iso', 63], ['compact', 12], ['compact', 25], ['compact', 40]].flatMap(([style, bore]) => [0, 1].map(ext => ['aircyl', { style, bore, S: 125, ext }])),
  ...[10, 16, 20, 25].flatMap(bore => [0, 1].map(open => ['gripper', { bore, Lf: 40, open }])),
  ...[10, 30, 50].flatMap(D => ['flat', 'bellows'].map(style => ['cup', { D, style, hl: 40 }])),
];

// what ui207 compares: records the docs (opened through sim.app.loadDocument) and the models
export async function r10Record(P, docs) {
  const { sim, S, A } = P;
  const out = { runs: {}, models: [] };
  for (const [n, doc] of Object.entries(docs)) {
    await sim.app.loadDocument(JSON.parse(JSON.stringify(doc)));
    const saved = JSON.stringify(sim.app.getDocument());
    const at = {};
    for (const t of [3.7, 11.3, 20]) { sim.run.advance(t - A.world.t); at[t] = { poses: sim.run.poses().map(p => [p.id, p.pos.map(r6), p.rot.map(r6)]), eq: sim.run.equipment() }; }
    out.runs[n] = { saved, events: sim.run.events(), at, csv: sim.run.exportCsv().text };
    sim.run.reset();
  }
  sim.app.new({ title: 'models' });
  for (const [type, params] of MODELS) {
    const it = sim.line.add({ type, pos: [120, -340, 25], rot: [0, 0, 33], params });
    const g = A.world.rt.get(it.id).g; g.updateMatrixWorld(true);
    let meshes = 0; g.traverse(o => { if (o.isMesh) meshes++; });
    const b = new THREE.Box3().setFromObject(g);
    out.models.push({ type, params, meshes, box: [...b.min.toArray(), ...b.max.toArray()].map(x => Math.round(x * 1000) / 1000) });
    sim.line.remove(it.id);
  }
  return out;
}

// the generator (run with the b2fefd2 build as dist/, see above)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { simPage } = await import('./sim-page.mjs');
  const { demoDoc } = await import('../../src/equipment/sample-line.js');
  const r9 = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/r9-base-58f85d0.json'), 'utf8'));
  const docs = { hand: r9.docs.hand, act: ACT_DOC, sample: JSON.parse(JSON.stringify(demoDoc())) };
  for (const f of ['line-78bd44d.json', 'line-94aa5b9.json']) docs[f] = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures', f), 'utf8'));
  const P = await simPage();
  const out = { built: 'b2fefd2', docs, ...(await r10Record(P, docs)) };
  const dst = path.join(root, 'test/fixtures/r10-base-b2fefd2.json');
  fs.writeFileSync(dst, JSON.stringify(out));
  console.log('written', Object.keys(out.runs), out.models.length, fs.statSync(dst).size, P.errs);
  P.end();
}
