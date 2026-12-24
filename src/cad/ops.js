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
const I34 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
// a · b for 3x4 row-major placements (b first, then a)
function mul34(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return o.map(x => Math.abs(x) < 1e-12 ? 0 : x);
}
// Names STEP writers give to labels that say nothing (OpenCascade, CATIA, Creo, SolidWorks bodies).
const meanName = s => { const t = String(s || '').trim(); return t && !/^(solid|compound|shell|assembly|open cascade step translator.*|unnamed|none|nauo\d*|=>\[[\d:]*\])$/i.test(t) ? t : ''; };
// Mesh fineness that suits the size of a body: 0.15 mm on small parts, coarser on big frames, so a large
// STEP assembly stays light on the GPU. Faces and edges for mates are exact whatever the mesh.
function deflOf(k, s) {
  try { const b = bboxOf(k, s), d = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]); return Math.max(0.15, Math.min(2, d / 1200)); } catch { return 0.15; }
}
const rgbOf = c => Array.isArray(c) && c.length >= 3 && c.every(Number.isFinite) ? c.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, x)) * 1000) / 1000) : null;

// A STEP file read with its assembly structure (XCAF): each part once, in its own coordinates, and each
// placed copy of it (an instance) with its placement in the file, its name and its color, the way
// SolidWorks opens a STEP assembly. The app's sub-assemblies are one level deep, so a sub-assembly at the
// top level of the file (a direct child of its root assembly) is kept as a group: each of its instances
// carries grp (the group's number in the file) and gname (its name, the product's, else the instance's
// without a <n> instance number); anything nested deeper is flattened into that group. A root that only
// wraps one assembly is looked through.
// Returns { bodies: [{ shape, name, color }], inst: [{ body, m, name, color, grp?, gname? }] } or null
// when the file has no assembly data the kernel could read.
const noInst = s => String(s || '').replace(/\s*<\d+>$/, '').trim();
function stepTree(k, text) {
  let doc = null;
  try { doc = k.importXCAFFromSTEP(String(text || '')); } catch { return null; }
  try {
    const protos = new Map(), bodies = [], inst = [], grps = [];
    const subColor = lab => { try { for (const s of doc.getSubShapes(lab)) { const i = doc.getLabelInfo(s); if (i.hasColor) return rgbOf(i.color); } } catch { /* none */ } return null; };
    const refAsm = c => { try { const i = doc.getLabelInfo(c); if (!i.isComponent) return false; const r = doc.getReferredLabel(c); return r != null && doc.getLabelInfo(r).isAssembly; } catch { return false; } };
    // lvl: how many assemblies are above (0 at the root); g: the group the instances go into
    const walk = (lab, M, name, color, depth, lvl, g) => {
      if (depth > 32) return;
      const info = doc.getLabelInfo(lab);
      if (info.isComponent) {
        const ref = doc.getReferredLabel(lab); if (ref == null) return;
        walk(ref, mul34(M, doc.getLocation(lab)), meanName(info.name) || name, info.hasColor ? rgbOf(info.color) : color, depth + 1, lvl, g);
        return;
      }
      if (info.isAssembly) {
        if (lvl === 1 && g == null) { g = grps.length; grps.push(meanName(info.name) || noInst(name) || `Sub-assembly${g + 1}`); }
        const kids = doc.getChildren(lab), through = lvl === 0 && kids.length === 1 && refAsm(kids[0]);
        for (const c of kids) walk(c, M, '', color, depth + 1, through ? lvl : lvl + 1, g);
        return;
      }
      let P = protos.get(info.labelId);
      if (!P) {
        const sh = info.shapeHandle; let solids = [];
        if (sh) { try { solids = k.getSubShapes(sh, 'solid'); } catch { solids = []; } if (!solids.length) { try { if (k.getSubShapes(sh, 'face').length) solids = [sh]; } catch { /* nothing to show */ } } }
        P = { first: bodies.length, n: solids.length, name: meanName(info.name), color: info.hasColor ? rgbOf(info.color) : subColor(lab) };
        solids.forEach((s, i) => bodies.push({ shape: s, name: P.name, color: P.color, part: solids.length > 1 ? i + 1 : 0 }));
        protos.set(info.labelId, P);
      }
      for (let i = 0; i < P.n; i++) inst.push({ body: P.first + i, m: M, name: name || P.name, color: color || P.color, sub: P.n > 1 ? i + 1 : 0, ...(g != null ? { grp: g, gname: grps[g] } : {}) });
    };
    const roots = doc.getRoots();
    for (const r of roots) walk(r, I34, '', null, 0, roots.length > 1 ? 1 : 0, null);
    return bodies.length ? { bodies, inst } : null;
  } catch { return null; } finally { try { doc.close(); } catch { /* closed */ } }
}

// The bodies a component's body index refers to: for a STEP source read with its assembly structure
// (xcaf) the parts in their own coordinates, each once (the same list srcBodies gives the app); otherwise
// the solids of the source. Using the placed, flattened solids of an xcaf file would apply the file's
// placement twice and shift the index of every body after a part the file reuses.
function bodyShapes(k, src) {
  if (src && src.kind === 'step' && src.xcaf) { const T = stepTree(k, src.text); if (T) return T.bodies.map(b => b.shape); }
  return srcShapes(k, src);
}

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
    // A STEP source marked xcaf is read with its assembly structure: its bodies are the parts in their own
    // coordinates and inst lists every placed copy (body, 3x4 placement, name, color) as the file has them.
    srcBodies({ src }) {
      if (src && src.kind === 'step' && src.xcaf) {
        const T = stepTree(k, src.text);
        if (T) {
          const base = src.name || 'Part';
          const first = i => { const x = T.inst.find(j => j.body === i); return x && x.name; };
          const bodies = T.bodies.map((b, i) => ({ name: (b.name || first(i) || `${base}${T.bodies.length > 1 ? ' ' + (i + 1) : ''}`) + (b.part ? ` Body ${b.part}` : ''), color: b.color, mesh: meshOf(k, b.shape, { defl: deflOf(k, b.shape) }), volume: k.getVolume(b.shape), bbox: bboxOf(k, b.shape) }));
          const inst = T.inst.map(x => ({ body: x.body, m: x.m, name: (x.name || bodies[x.body].name.replace(/ Body \d+$/, '')) + (x.sub ? ` Body ${x.sub}` : ''), color: x.color || null, ...(x.grp != null ? { grp: x.grp, gname: x.gname } : {}) }));
          k.releaseAll();
          return { bodies, inst };
        }
      }
      const shapes = srcShapes(k, src);
      const bodies = shapes.map((s, i) => ({ name: shapes.length > 1 ? `${src.name || 'Body'} ${i + 1}` : src.name || 'Part', mesh: meshOf(k, s), volume: k.getVolume(s), bbox: bboxOf(k, s) }));
      k.releaseAll();
      return { bodies };
    },
    // An assembly as one STEP file: each instance is a placed copy of its source body, named and colored.
    // parts: [{ src, body, m (3x4 row-major placement), name, pname (its part's name), color [r,g,b] 0..1, grp (sub-assembly id),
    // gname (its name), ginst (its instance label, e.g. gearbox<2>) }];
    // srcs: { key: src }.
    asmStep({ title = 'Assembly', parts = [], srcs = {} } = {}) {
      if (!parts.length) throw new Error('The assembly has no parts to export');
      const cache = new Map(), placed = [];
      for (const p of parts) {
        if (!cache.has(p.src)) cache.set(p.src, bodyShapes(k, srcs[p.src]));
        const sh = cache.get(p.src)[p.body || 0];
        if (!sh) throw new Error(`${p.name || 'A part'} refers to a body its file does not have`);
        if (!isRigid(p.m)) throw new Error(`${p.name || 'A part'} has no valid placement`);
        placed.push(k.located(sh, p.m));
      }
      // parts with the same grp (the id of a sub-assembly of the app) go into one nested assembly, as SolidWorks
      // writes them; gname names it (its product) and ginst its instance (gearbox<2>). Two sub-assemblies that
      // share a name stay two nested assemblies.
      const top = [];
      parts.forEach((p, i) => {
        if (p.grp) { let g = top.find(e => e.grp === p.grp); if (!g) top.push(g = { grp: p.grp, name: String(p.gname || p.grp), inst: p.ginst ? String(p.ginst) : '', idx: [] }); g.idx.push(i); }
        else top.push({ idx: [i] });
      });
      const doc = k.createXCAFDocument();
      try {
        doc.setLengthUnit('mm');
        const root = doc.addShape(k.makeCompound(top.map(e => e.grp ? k.makeCompound(e.idx.map(i => placed[i])) : placed[e.idx[0]])), { assembly: true, name: title });
        // the instance takes the component's name (lblock 2), its product the part's name (lblock (opposite
        // hand)), as SolidWorks writes them, so the part keeps its name when the file is opened again
        const nameIt = (c, p) => {
          if (p.name) doc.setName(c, p.name);
          if (p.pname) { try { const r = doc.getReferredLabel(c); if (r != null) doc.setName(r, String(p.pname)); } catch { /* named on the instance only */ } }
          if (Array.isArray(p.color)) { try { doc.setColor(doc.getReferredLabel(c) ?? c, p.color); } catch { /* color is optional */ } }
        };
        doc.getChildren(root).forEach((c, i) => {
          const e = top[i]; if (!e) return;
          if (!e.grp) return nameIt(c, parts[e.idx[0]]);
          doc.setName(c, e.inst || e.name);
          const ref = doc.getReferredLabel(c); if (ref == null) return;
          try { doc.setName(ref, e.name); } catch { /* named on the component */ }
          doc.getChildren(ref).forEach((cc, j) => { const p = parts[e.idx[j]]; if (p) nameIt(cc, p); });
        });
        return { text: doc.exportSTEP(), count: parts.length };
      } finally { doc.close(); k.releaseAll(); }
    },
    // An opposite-hand copy of one body of a source (Mirror Components' "Create opposite-hand version"):
    // the body mirrored about the plane through p with normal n (in the body's own coordinates), as the
    // text of a STEP file of one solid, so it is kept as a part source of its own.
    mirrorBody({ src, body = 0, p = [0, 0, 0], n = [1, 0, 0] } = {}) {
      try {
        const sh = bodyShapes(k, src)[body || 0];
        if (!sh) throw new Error('The component refers to a body its file does not have');
        const m = k.mirror(sh, { x: +p[0] || 0, y: +p[1] || 0, z: +p[2] || 0 }, { x: +n[0] || 0, y: +n[1] || 0, z: +n[2] || 0 });
        return { text: k.exportStep(m), volume: k.getVolume(m) };
      } finally { k.releaseAll(); }
    },
    // Interference Detection: every pair of placed parts whose solids overlap, with the volume they share
    // (mm³), its box and a light mesh of it to show. Parts that only touch (a shared face) don't interfere.
    // parts: [{ src, body, m (3x4 placement) }]; srcs: { key: src }. Boxes are checked first, so only parts
    // whose boxes overlap go through the kernel's Boolean common. minVol: smallest volume reported.
    interfere({ parts = [], srcs = {}, minVol = 1e-3 } = {}) {
      const cache = new Map(), placed = [], boxes = [];
      try {
        for (const p of parts) {
          if (!cache.has(p.src)) cache.set(p.src, bodyShapes(k, srcs[p.src]));
          const sh = cache.get(p.src)[p.body || 0];
          if (!sh || !isRigid(p.m)) { placed.push(null); boxes.push(null); continue; }
          const L = k.located(sh, p.m); placed.push(L);
          try { boxes.push(bboxOf(k, L)); } catch { boxes.push(null); }
        }
        const pairs = [], E = 1e-6;
        for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
          const a = boxes[i], b = boxes[j]; if (!a || !b) continue;
          if ([0, 1, 2].some(x => a[1][x] <= b[0][x] + E || b[1][x] <= a[0][x] + E)) continue; // boxes apart or touching
          let c = null, vol = 0;
          try { c = k.common(placed[i], placed[j]); vol = k.getVolume(c); } catch { continue; }
          if (!(vol > minVol)) continue;
          let box = null, mesh = null;
          try { box = bboxOf(k, c); } catch { /* no box */ }
          try { const m = k.meshShape(c, { linearDeflection: 0.5, angularDeflection: 0.5 }); mesh = { pos: Array.from(m.positions), idx: Array.from(m.indices) }; } catch { /* no mesh */ }
          pairs.push({ i, j, vol, box, mesh });
        }
        return { pairs, n: parts.length };
      } finally { k.releaseAll(); }
    },
    // A box, for checking that the kernel answers with a real mesh.
    box({ x = 10, y = 10, z = 10 } = {}) {
      const b = k.makeBox(x, y, z), r = { mesh: meshOf(k, b), step: k.exportStep(b), volume: k.getVolume(b) };
      k.releaseAll();
      return r;
    },
  };
}
