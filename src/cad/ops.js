// The operations the CAD worker runs on the OpenCascade kernel. Each takes and returns plain data,
// so the same code runs in the browser's worker, in Node tests and wherever a test supplies a kernel.
import { meshOf } from './mesh.js';
import { buildPart, bboxOf } from './part-build.js';

export function makeOps(k) {
  return {
    ping: () => 'pong',
    // Bodies in a STEP file, each as a mesh with its face and edge tables.
    importStep({ text }) {
      const sh = k.importStep(text), solids = k.getSubShapes(sh, 'solid');
      const bodies = (solids.length ? solids : [sh]).map((s, i) => ({ name: `Body ${i + 1}`, mesh: meshOf(k, s), volume: k.getVolume(s) }));
      k.releaseAll();
      return { bodies };
    },
    // Rebuild of a part's feature list: the body's mesh and volume, and how each feature went.
    partBuild({ feats = [], upto } = {}) {
      const r = buildPart(k, feats, { upto: upto ?? Infinity });
      const out = { status: r.status, frames: r.frames, mesh: null, volume: 0, bbox: null };
      if (r.body) { out.mesh = meshOf(k, r.body); out.volume = k.getVolume(r.body); out.bbox = bboxOf(k, r.body); }
      k.releaseAll();
      return out;
    },
    // The part's body as a STEP file.
    partStep({ feats = [] } = {}) {
      const r = buildPart(k, feats), bad = Object.values(r.status).filter(s => !s.ok).length;
      if (!r.body) { k.releaseAll(); throw new Error('The part has no solid body to export'); }
      const text = k.exportStep(r.body); k.releaseAll();
      return { text, bad };
    },
    // A box, for checking that the kernel answers with a real mesh.
    box({ x = 10, y = 10, z = 10 } = {}) {
      const b = k.makeBox(x, y, z), r = { mesh: meshOf(k, b), step: k.exportStep(b), volume: k.getVolume(b) };
      k.releaseAll();
      return r;
    },
  };
}
