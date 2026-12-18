// The operations the CAD worker runs on the OpenCascade kernel. Each takes and returns plain data,
// so the same code runs in the browser's worker, in Node tests and wherever a test supplies a kernel.
import { meshOf } from './mesh.js';
import { buildPart, bboxOf } from './part-build.js';

// The solids a part source is made of: a part's body, or each solid of a STEP file.
// src: { kind: 'part', feats } or { kind: 'step', text }.
function srcShapes(k, src) {
  if (!src || typeof src !== 'object') throw new Error('Unknown part source');
  if (src.kind === 'part') {
    const r = buildPart(k, src.feats || []);
    if (!r.body) throw new Error(`${src.name || 'The part'} has no solid body`);
    return [r.body];
  }
  if (src.kind === 'step') {
    const sh = k.importStep(String(src.text || '')), solids = k.getSubShapes(sh, 'solid');
    return solids.length ? solids : [sh];
  }
  throw new Error('Unknown part source');
}
// 3x4 row-major rigid placement, as occt-wasm takes it.
const isRigid = m => Array.isArray(m) && m.length === 12 && m.every(Number.isFinite);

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
    // The bodies of a part source (a .part.json part or a STEP file), each as a mesh with its tables.
    srcBodies({ src }) {
      const shapes = srcShapes(k, src);
      const bodies = shapes.map((s, i) => ({ name: shapes.length > 1 ? `${src.name || 'Body'} ${i + 1}` : src.name || 'Part', mesh: meshOf(k, s), volume: k.getVolume(s), bbox: bboxOf(k, s) }));
      k.releaseAll();
      return { bodies };
    },
    // An assembly as one STEP file: each instance is a placed copy of its source body, named and colored.
    // parts: [{ src, body, m (3x4 row-major placement), name, color [r,g,b] 0..1 }]; srcs: { key: src }.
    asmStep({ title = 'Assembly', parts = [], srcs = {} } = {}) {
      if (!parts.length) throw new Error('The assembly has no parts to export');
      const cache = new Map(), placed = [];
      for (const p of parts) {
        if (!cache.has(p.src)) cache.set(p.src, srcShapes(k, srcs[p.src]));
        const sh = cache.get(p.src)[p.body || 0];
        if (!sh) throw new Error(`${p.name || 'A part'} refers to a body its file does not have`);
        if (!isRigid(p.m)) throw new Error(`${p.name || 'A part'} has no valid placement`);
        placed.push(k.located(sh, p.m));
      }
      const doc = k.createXCAFDocument();
      try {
        doc.setLengthUnit('mm');
        const root = doc.addShape(k.makeCompound(placed), { assembly: true, name: title });
        doc.getChildren(root).forEach((c, i) => {
          const p = parts[i]; if (!p) return;
          if (p.name) doc.setName(c, p.name);
          if (Array.isArray(p.color)) { try { doc.setColor(doc.getReferredLabel(c) ?? c, p.color); } catch { /* color is optional */ } }
        });
        return { text: doc.exportSTEP(), count: parts.length };
      } finally { doc.close(); k.releaseAll(); }
    },
    // A box, for checking that the kernel answers with a real mesh.
    box({ x = 10, y = 10, z = 10 } = {}) {
      const b = k.makeBox(x, y, z), r = { mesh: meshOf(k, b), step: k.exportStep(b), volume: k.getVolume(b) };
      k.releaseAll();
      return r;
    },
  };
}
