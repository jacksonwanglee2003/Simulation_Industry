// sim.part: the Part environment: open, new, the feature tree, sketches (entities, relations, dimensions),
// features (Extruded Boss/Cut, Revolved Boss/Cut, Fillet, Chamfer, Hole Wizard, Linear/Circular Pattern,
// Mirror) through their PropertyManagers, the body's faces and edges, rebuild, Export STEP.
import { S, poke } from '../core/state.js';
import * as K from '../cad/sketch.js';
import { faceFrame } from '../cad/part-build.js';
import { closeDesigner } from '../document/designer.js';
import { addRelation, closePart, deleteFeature, editSketch, editing, exitSketch, newPart, openPart, persistPart, setDim, skEdit, sketchSolver, startSketch } from '../document/part.js';
import { partHooks } from '../document/part-hooks.js';
import { KINDS, bodySig, cancelFeature, editFeature, exportStep, kindOf, newFeature, okFeature, openPartFile, previewNow, rebuild, setDraft } from '../document/part-features.js';
import { SimError, batchQ, bool, def, fail, stopErrOf, idle, listen, listenAsync, mode, nameArg, noSwitch, num, oneOf, shown, partFree, partQ, round, said, until, clone } from './core.js';
import { partStep } from './app.js';

const P = (name, meta, fn) => def('part', name, { modes: ['part'], ...meta }, fn);
// The Part calls that return a Promise run one after another (Promise.all on them is safe); a synchronous
// call that changes the part while one of them is still working throws BUSY.
let chain = Promise.resolve();
// cur: the list of batch calls (core.js batchQ.calls) of the Part call working now (they run one at a time). A call of a
// batch that was stopped (Stop, its time limit) does not start, and stops before it changes the part (live(), after
// each wait), so nothing lands after the batch was taken back.
let cur = { L: null, full: '' };
const live = () => { const x = stopErrOf(cur.L, cur.full); if (x) throw x; };
const serial = (full, fn, anyMode) => (...a) => {
  if (!partQ.pending++) partQ.rev = S.rev;
  const L = batchQ.calls;
  const left = () => !anyMode && mode() !== 'part';
  const wm = () => new SimError('WRONG_MODE', `${full}: the app left the Part environment before this call could finish. Call sim.part.open() first.`);
  // a call that fails leaves the part as it was, and then rev too (no 'change' for a change that did not happen)
  let rev0 = null, part0 = null;
  const run = chain.then(() => { cur = { L, full }; live(); if (left()) throw wm(); rev0 = S.rev; part0 = S.part ? JSON.stringify(S.part) : null; return fn(...a); })
    .finally(() => { cur = { L: null, full: '' }; })
    .catch(e => {
      if (rev0 != null && S.rev !== rev0 && (S.part ? JSON.stringify(S.part) : null) === part0) S.rev = rev0;
      throw (!(e instanceof SimError) && left()) || (e instanceof SimError && e.code === 'INTERNAL' && left()) ? wm() : e;
    });
  chain = run.then(() => { }, () => { });
  // the rev published (core.js publicRev) moves on once the last pending call has settled: one 'change' for what
  // changed, none for a call that failed and was rolled back
  return run.finally(() => { if (!--partQ.pending) { if (S.rev < partQ.rev) S.rev = partQ.rev; poke(); } });
};
const notBusy = partFree;

const featJSON = f => {
  const st = S.pe.full && S.pe.full.status && S.pe.full.status[f.id];
  const o = { id: f.id, name: f.name, type: kindOf(f) };
  if (f.t === 'sketch') { o.plane = typeof f.plane === 'string' ? f.plane : 'face'; o.state = f.state || null; o.entities = f.sk.ents.length; o.relations = f.sk.cons.length; }
  else { o.ok = st ? !!st.ok : null; if (st && !st.ok) o.error = st.err; if (st && st.warn) o.warning = st.warn; }
  o.suppressed = !!f.off;
  return o;
};
const needFeat = (full, id) => { const i = S.part.feats.findIndex(f => f.id === id || f.name === id); if (i < 0) fail('NOT_FOUND', `${full}: no feature ${id}. sim.part.get().features lists them.`); return i; };
const settle = async () => { await until(() => !S.pe || !S.pe.busy, 120000, 'the part to rebuild'); live(); };
const noDlg = full => { if (S.pe.dlg) fail('REFUSED', `${full}: a feature PropertyManager is open. Call sim.part.cancel() first.`); };

P('open', {
  summary: 'Open the Part environment (Part on the toolbar) on the part kept in this browser, or on a .part.json document. From Assembly or Library it goes back to the line first. Resolves once the sketch solver is loaded and the part is rebuilt.',
  modes: null,
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.doc', type: 'object', doc: true, desc: 'A .part.json document (kind "part")' }],
  returns: 'Promise<sim.part.get()>', example: 'await sim.part.open()',
}, (o = {}, ...rest) => { if (S.mode !== 'part' || (o && o.doc)) noSwitch('sim.part.open'); return openSerial(o, ...rest); });
const openSerial = serial('sim.part.open', async (o = {}) => {
  if (o.doc && o.doc.kind !== 'part') fail('BAD_ARG', "sim.part.open: opts.doc must be a part document (kind 'part')");
  if (S.mode !== 'part') { idle('sim.part.open'); if (S.mate) fail('REFUSED', 'sim.part.open: a Mate PropertyManager is open. Call sim.mates.cancel() first.'); }
  if (S.mode === 'design') closeDesigner();
  if (S.mode !== 'part') openPart(o.doc ? clone(o.doc) : undefined);
  else if (o.doc) { if (!listen(() => openPartFile((o.doc.name || 'Part') + '.part.json', JSON.stringify(o.doc)))) fail('REFUSED', `sim.part.open: ${said()}`); }
  await sketchSolver(); await settle();
  return get();
}, true);
P('close', {
  summary: 'Close the Part environment (Back to Line, or Back to the assembly or library component the part was opened from with Edit Part). The part stays in this browser.',
  params: [], returns: 'the new mode', example: 'sim.part.close()',
}, () => { notBusy('sim.part.close'); if (S.mode === 'part') noSwitch('sim.part.close'); closePart(); return mode(); });
P('new', {
  summary: 'Start a new empty part (New Part). Undo brings the last one back.',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.name', type: 'string', desc: 'Part name' }], returns: 'sim.part.get()', example: "sim.part.new({ name: 'Bracket' })",
}, (o = {}) => {
  if (o.name != null && !o.name.trim()) fail('BAD_ARG', 'sim.part.new: opts.name must not be empty');
  notBusy('sim.part.new'); noDlg('sim.part.new'); if (editing()) exitSketch(); newPart();
  if (o.name) { S.part.name = o.name.trim(); const el = document.getElementById('pName'); if (el) el.value = S.part.name; persistPart(); }
  return get();
});
function get() {
  const F = S.pe.full;
  return { name: S.part.name, features: S.part.feats.map(featJSON), sketch: editing() ? editing().id : null, busy: !!S.pe.busy,
    ...(F && F.mesh ? { volume: round(F.volume, 1000), bbox: F.bbox ? F.bbox.map(v => v.map(x => round(x))) : null } : { volume: 0, bbox: null }),
    ...(S.pe.dlg ? { open: { type: S.pe.dlg.kind, error: S.pe.dlg.err || null } } : {}) };
}
P('get', {
  summary: 'The part: name, features in tree order (id, name, type, ok/error for solids, state for sketches), the sketch being edited, volume (mm³) and bounding box of the solid.',
  params: [], returns: '{ name, features: [{ id, name, type, suppressed, ok?, error?, warning?, plane?, state?, entities?, relations? }], sketch, busy, volume, bbox, open? } (ok, error, warning: solid features; plane, state, entities, relations: sketches; open: the feature PropertyManager left open)', example: 'sim.part.get()',
}, get);

// ---- body faces and edges
function bodyList(kind) {
  const F = S.pe.full, m = F && F.mesh; if (!m) return [];
  const tab = kind === 'face' ? m.faces : m.edges;
  return tab.map((info, index) => {
    const o = { index, kind, type: kind === 'face' ? (info.k === 'axis' ? info.s || 'cylinder' : info.k) : info.k };
    if (kind === 'face') { o.point = info.p.map(x => round(x)); if (info.n) o.normal = info.n.map(x => round(x, 1e6)); if (info.r) o.radius = round(info.r); o.area = round(info.a, 100); }
    else { o.point = info.m.map(x => round(x)); if (info.k === 'line') { o.a = info.a.map(x => round(x)); o.b = info.b.map(x => round(x)); } if (info.k === 'circle') { o.center = info.c.map(x => round(x)); o.normal = info.n.map(x => round(x, 1e6)); o.radius = round(info.r); } o.length = round(info.l); }
    o.ref = bodySig({ kind, info }, F);
    return o;
  });
}
const FACE_TYPES = ['plane', 'cylinder', 'cone', 'other'], EDGE_TYPES = ['line', 'circle', 'curve']; // list filters: an unknown type is BAD_ARG (C107)
P('faces', {
  summary: "The faces of the solid (after the last rebuild): index, type ('plane', 'cylinder', 'cone', 'other'), a point and the normal (planes) or the axis (cylinders), radius, area, and a ref for features (Fillet, Chamfer, Hole face, Mirror plane, Up To Face) or sketchOn.",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.type', type: 'string', desc: "Only 'plane', 'cylinder', 'cone' or 'other' (another value is BAD_ARG)" }, { name: 'opts.normal', type: 'number[3]', desc: 'Only planes facing this way' }],
  returns: "Promise<[{ index, kind: 'face', type, point, normal?, radius?, area, ref }]>", example: "(await sim.part.faces({ normal: [0, 0, 1] }))[0].ref",
}, serial('sim.part.faces', async (o = {}) => {
  await settle();
  let l = bodyList('face');
  if (o.type != null) { oneOf('sim.part.faces', 'opts.type', o.type, FACE_TYPES); l = l.filter(f => f.type === o.type); }
  if (o.normal) { const n = o.normal, L = Math.hypot(...n) || 1; l = l.filter(f => f.normal && f.type === 'plane' && (f.normal[0] * n[0] + f.normal[1] * n[1] + f.normal[2] * n[2]) / L > 0.99); }
  return l;
}));
P('edges', {
  summary: "The edges of the solid: index, type ('line', 'circle', 'curve'), midpoint, ends (lines), centre, normal and radius (circles), length, and a ref for Fillet and Chamfer or a pattern direction.",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.type', type: 'string', desc: "Only 'line', 'circle' or 'curve' (another value is BAD_ARG)" }],
  returns: "Promise<[{ index, kind: 'edge', type, point, a?, b?, center?, normal?, radius?, length, ref }]>", example: "await sim.part.edges({ type: 'line' })",
}, serial('sim.part.edges', async (o = {}) => { if (o.type != null) oneOf('sim.part.edges', 'opts.type', o.type, EDGE_TYPES); await settle(); const l = bodyList('edge'); return o.type ? l.filter(e => e.type === o.type) : l; }));
// a face or edge given as { face: i } / { edge: i } or a ref from faces() / edges()
function bodyRef(full, r, want) {
  if (typeof r === 'string') return r;
  if (!r || typeof r !== 'object') fail('BAD_ARG', `${full}: a face or edge is a ref from sim.part.faces()/edges(), or { face: index } / { edge: index }`);
  if (r.ref) return clone(r.ref);
  if (r.k) return clone(r); // a ref (signature) from faces() / edges()
  const F = S.pe.full, m = F && F.mesh;
  for (const kind of ['face', 'edge']) if (r[kind] != null) {
    if (want && !want.includes(kind)) fail('BAD_ARG', `${full}: give a ${want.join(' or ')} here`);
    const tab = m ? (kind === 'face' ? m.faces : m.edges) : []; const info = tab[r[kind]];
    if (!info) fail('NOT_FOUND', `${full}: the solid has no ${kind} ${r[kind]} (it has ${tab.length})`);
    return bodySig({ kind, info }, F);
  }
  fail('BAD_ARG', `${full}: unknown face or edge ${JSON.stringify(r)}`);
}

// ---- sketches
const PLANES = ['XY', 'XZ', 'YZ'];
function entJSON(sk, e) { const o = { id: e.id, type: e.t }; for (const k of ['a', 'b', 'c', 'p']) if (e[k]) o[k] = e[k].map(x => round(x)); if (e.r != null) o.r = round(e.r); if (e.t === 'arc') { o.start = round(e.a0 * 180 / Math.PI, 1000); o.end = round(e.a1 * 180 / Math.PI, 1000); } if (e.cons) o.construction = true; return o; }
function sketchJSON(f) {
  const sk = f.sk, st = editing() === f ? S.pe.st : null;
  return { id: f.id, name: f.name, plane: typeof f.plane === 'string' ? f.plane : { origin: f.plane.o, x: f.plane.x, y: f.plane.y, normal: f.plane.n }, editing: editing() === f,
    state: (st && st.state) || f.state || null, dof: st ? st.dof : null, entities: sk.ents.map(e => entJSON(sk, e)),
    relations: sk.cons.map(k => ({ id: k.id, type: k.t, refs: k.r.slice(), ...(K.DIMS.has(k.t) ? { value: round(k.t === 'angle' ? K.angleShown(k) : +k.v, 1e4) } : {}) })),
    ...(st && (st.conflict || []).length ? { conflicting: st.conflict.slice() } : {}), ...(st && (st.redundant || []).length ? { redundant: st.redundant.slice() } : {}) };
}
const needSketch = full => { const f = editing(); if (!f) fail('REFUSED', `${full}: no sketch is open. Open one with sim.part.addSketch({ keepOpen: true }) or sim.part.editSketch(id).`, { fix: 'sim.part.editSketch(id)' }); return f; };
// degenerate geometry (a line of length 0, a flat rectangle, an arc of no sweep) is refused: the kernel can not build it
const EPS = 1e-6, apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const finite2 = (full, v, nm) => { if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) fail('BAD_ARG', `${full}: ${nm} must be [u, v] in mm on the sketch plane (2 finite numbers), got ${Array.isArray(v) ? `[${v.map(shown).join(', ')}]` : shown(v)}`); return v; };
// Entities into the open sketch (one Undo step): line {a, b}, rect {p1, p2}, circle {c, r}, arc {c, r, start, end} (degrees,
// counterclockwise) or {p1, p2, mid} (3 points), point {p}, slot {p1, p2, width}. construction: true for construction geometry.
function addEnts(full, list) {
  const made = [];
  for (const [i, e] of list.entries()) if (!e || !['line', 'rect', 'circle', 'arc', 'point', 'slot'].includes(e.type)) fail('BAD_ARG', `${full}: entities[${i}].type must be line, rect, circle, arc, point or slot`);
  // all or nothing: an entity that fails takes back the ones added before it, and the Undo step
  const snap = K.clone(editing().sk), u0 = S.pe.undo.length;
  try { skEdit(sk => {
    for (const [i, e] of list.entries()) {
      const nm = `entities[${i}]`, cn = e.construction == null ? false : bool(full, nm + '.construction', e.construction);
      if (e.type === 'line') { const a = finite2(full, e.a, nm + '.a'), b = finite2(full, e.b, nm + '.b'); if (apart(a, b) < EPS) fail('BAD_ARG', `${full}: ${nm}: a line needs two different points (a and b are the same)`); made.push(K.addLine(sk, a, b, cn)); }
      else if (e.type === 'rect') { const a = finite2(full, e.p1, nm + '.p1'), b = finite2(full, e.p2, nm + '.p2'); if (Math.abs(a[0] - b[0]) < EPS || Math.abs(a[1] - b[1]) < EPS) fail('BAD_ARG', `${full}: ${nm}: a rectangle needs a width and a height (p1 and p2 are opposite corners and must differ in u and in v)`); made.push(...K.addRect(sk, a, b, cn)); }
      else if (e.type === 'circle') { num(full, nm + '.r', e.r, { gt: 0 }); made.push(K.addCircle(sk, finite2(full, e.c, nm + '.c'), e.r, cn)); }
      else if (e.type === 'point') made.push(K.addPoint(sk, finite2(full, e.p, nm + '.p'), cn));
      else if (e.type === 'slot') { const a = finite2(full, e.p1, nm + '.p1'), b = finite2(full, e.p2, nm + '.p2'); num(full, nm + '.width', e.width, { gt: 0 }); const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); if (l < 1e-6) fail('BAD_ARG', `${full}: ${nm}: p1 and p2 must differ`); const pw = [a[0] - d[1] / l * e.width / 2, a[1] + d[0] / l * e.width / 2]; made.push(...K.addSlot(sk, a, b, pw, cn)); }
      else if (e.c) {
        num(full, nm + '.r', e.r, { gt: 0 });
        const a0 = e.start === undefined ? 0 : num(full, nm + '.start', e.start), a1 = e.end === undefined ? 0 : num(full, nm + '.end', e.end);
        const sw = ((a1 - a0) % 360 + 360) % 360; if (sw < 1e-6 || sw > 360 - 1e-6) fail('BAD_ARG', `${full}: ${nm}: an arc needs start and end angles that differ (a whole turn is a circle: type 'circle')`);
        const D = Math.PI / 180; made.push(K.addArc(sk, finite2(full, e.c, nm + '.c'), e.r, a0 * D, a1 * D, cn));
      }
      else { const a = finite2(full, e.p1, nm + '.p1'), b = finite2(full, e.p2, nm + '.p2'), m = finite2(full, e.mid, nm + '.mid'); if (apart(a, b) < EPS || apart(a, m) < EPS || apart(b, m) < EPS) fail('BAD_ARG', `${full}: ${nm}: an arc needs three different points (p1, p2, mid)`); const r = K.arc3(sk, a, b, m, cn); if (!r) fail('BAD_ARG', `${full}: ${nm}: the three points are on one line`); made.push(r); }
    }
  }); } catch (err) {
    S.pe.undo.length = u0;
    skEdit(s => { s.ents = snap.ents; s.cons = snap.cons; s.n = snap.n; }, { undo: false });
    throw err;
  }
  return made.map(e => ({ id: e.id, type: e.t }));
}
// A dimension's value, checked before the sketch sees it (BAD_ARG, as every value out of range): an angle between 0 and
// 180°, dx / dy any finite number (signed), the other sizes above 0.
function dimValue(full, name, t, v) {
  if (t === 'angle') return num(full, `${name} (an angle, °)`, v, { gt: 0, lt: 180 });
  if (t === 'dx' || t === 'dy') return num(full, name, v);
  return num(full, `${name} (a size, mm)`, v, { gt: 0 });
}
function checkRefs(full, sk, refs) {
  for (const r of refs) { if (typeof r !== 'string') fail('BAD_ARG', `${full}: refs are strings like 'L1', 'L1.a', 'C1.c', 'O' (origin), 'H', 'V' (axes)`); if (!K.REF_PTS[r] && r !== 'H' && r !== 'V' && !(K.isPt(r) ? K.pt(sk, r) : K.ent(sk, r))) fail('NOT_FOUND', `${full}: the sketch has no ${r}. Entities: ${sk.ents.map(e => e.id).join(', ') || 'none'}`); }
}
// A relation or dimension as the Add Relations buttons and Smart Dimension add it: one that over-defines the
// sketch, or only repeats what the others already hold, is taken back and refused, as in the UI.
function relate(full, { type: t, refs, value }) {
  const f = needSketch(full), sk = f.sk;
  if (!K.CON_TYPES.includes(t)) fail('BAD_ARG', `${full}: unknown relation ${t}. Relations: ${K.CON_TYPES.join(', ')}`);
  if (!Array.isArray(refs) || !refs.length) fail('BAD_ARG', `${full}: refs must list the sketch items it relates`);
  checkRefs(full, sk, refs);
  if (K.DIMS.has(t) && value != null) dimValue(full, 'value', t, value);
  if (!K.DIMS.has(t) && value != null) fail('BAD_ARG', `${full}: ${t} takes no value`);
  const ap = K.applicable(sk, refs); if (!ap.includes(t)) fail('BAD_ARG', `${full}: ${K.CON_NAMES[t]} does not fit ${refs.join(', ')}. It takes: ${ap.join(', ') || 'nothing'}`);
  const was = S.pe.st ? S.pe.st.state : 'under', dof0 = S.pe.st ? S.pe.st.dof : Infinity, had = new Set(sk.cons.map(x => x.id)), snap = K.clone(sk);
  const back = msg => { S.pe.undo.pop(); skEdit(s => { s.ents = snap.ents; s.cons = snap.cons; s.n = snap.n; }, { undo: false }); fail('REFUSED', `${full}: ${msg}`); };
  const k = addRelation(t, refs), fresh = editing().sk.cons.filter(x => !had.has(x.id)).map(x => x.id);
  if (!k && !fresh.length) { S.pe.undo.pop(); fail('REFUSED', `${full}: ${K.CON_NAMES[t]} is already there on this selection`); }
  const st = S.pe.st, repeat = st && st.state !== 'over' && was !== 'over' && !(st.dof < dof0);
  if (st && (repeat || (st.state === 'over' && (was !== 'over' || fresh.some(id => st.conflict.includes(id) || st.redundant.includes(id))))))
    back(`${K.CON_NAMES[t]} ${!repeat && fresh.some(id => st.conflict.includes(id)) ? 'conflicts with the relations or dimensions already in the sketch' : 'is already set by the other relations and dimensions'} (it would over-define the sketch), so it was not added`);
  if (K.DIMS.has(t) && value != null && k) {
    const v = t === 'angle' ? K.angleFromShown(k, value) : value;
    if (!listen(() => setDim(k.id, v))) back(`the sketch can't take ${K.CON_NAMES[t]} = ${value}${said() ? ' (' + said() + ')' : ''}`);
  }
  return k ? k.id : fresh[fresh.length - 1];
}
P('addSketch', {
  summary: "Make a sketch, as Sketch on a plane then the sketch tools, Add Relations and Smart Dimension do: on 'XY' (Top), 'XZ' (Front), 'YZ' (Right) or a flat face of the solid ({ face: index } or a ref from sim.part.faces()). Entities get ids (L1, C2, A3, P4...), their points are L1.a / L1.b (line ends), C2.c (centre), A3.s / A3.e (arc ends), P4.p; the origin is O and the axes H and V. Relations (coincident, horizontal, vertical, parallel, perpendicular, tangent, equal, symmetric, midpoint, concentric, coradial, collinear, fix) and dimensions (distance, dx, dy, radius, diameter, angle with a value) may refer to the new ids. A relation that over-defines the sketch is refused, as in the app. The sketch closes (Exit Sketch) unless keepOpen. A call that fails leaves the part as it was.",
  params: [{ name: 'opts', type: 'object', required: true }, { name: 'opts.plane', type: 'string|object', required: true, desc: "'XY', 'XZ', 'YZ', or a flat face { face: index } / ref" },
    { name: 'opts.entities', type: 'object[]', desc: 'line {a, b}, rect {p1, p2}, circle {c, r}, arc {c, r, start, end} or {p1, p2, mid}, point {p}, slot {p1, p2, width}; construction: true (true or false only); coordinates [u, v] in mm on the plane' },
    { name: 'opts.relations', type: 'object[]', desc: "[{ type, refs: ['L1', 'H'] }] and dimensions [{ type: 'distance', refs: ['L1'], value: 40 }]" },
    { name: 'opts.name', type: 'string', desc: 'Sketch name' }, { name: 'opts.keepOpen', type: 'boolean', desc: 'Leave the sketch open for more' }],
  returns: 'Promise<the sketch, as sim.part.sketch> (editing: true only with keepOpen)',
  example: "const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [100, 60] }, { type: 'circle', c: [50, 30], r: 10 }],\n  relations: [{ type: 'coincident', refs: ['L1.a', 'O'] }, { type: 'distance', refs: ['L1'], value: 100 }, { type: 'distance', refs: ['L2'], value: 60 }] });",
}, serial('sim.part.addSketch', async o => {
  const full = 'sim.part.addSketch'; noDlg(full);
  await sketchSolver(); await settle();
  // a call that fails leaves the part as it was: no half-made sketch, no extra Undo step, and the sketch that was
  // open (if one was) open again
  if (typeof o.plane === 'string') oneOf(full, 'opts.plane', o.plane, PLANES);
  const was = editing() ? editing().id : null;
  if (was) exitSketch();
  const u1 = S.pe.undo.length;
  const snap = JSON.stringify(S.part), u0 = S.pe.undo.length;
  const rollback = () => {
    if (editing()) { exitSketch(); S.part = JSON.parse(snap); S.pe.undo.length = u0; S.pe.tsel = null; persistPart(); rebuild(); partHooks.redraw(); }
    const i = was ? S.part.feats.findIndex(x => x.id === was) : -1; if (i >= 0) editSketch(i);
  };
  let f;
  try {
    if (typeof o.plane === 'string') startSketch(o.plane);
    else {
      const ref = bodyRef(full, o.plane, ['face']), F = S.pe.full, m = F && F.mesh;
      const i = m ? m.faces.findIndex(fc => JSON.stringify(bodySig({ kind: 'face', info: fc }, F)) === JSON.stringify(ref)) : -1;
      const info = i >= 0 ? m.faces[i] : null; if (!info || info.k !== 'plane') fail('BAD_ARG', `${full}: opts.plane must be a flat face of the solid (sim.part.faces({ type: 'plane' }))`);
      startSketch(faceFrame(info), ref);
    }
    f = editing(); if (!f) fail('REFUSED', `${full}: the sketch did not open${said() ? ': ' + said() : ''}`);
    if (o.name) f.name = o.name;
    if (o.entities) addEnts(full, o.entities);
    for (const [i, r] of (o.relations || []).entries()) { if (!r || typeof r !== 'object') fail('BAD_ARG', `${full}: relations[${i}] must be { type, refs, value? }`); relate(`${full} relations[${i}]`, r); }
  } catch (e) { rollback(); throw e; }
  if (S.pe.undo.length > u1 + 1) S.pe.undo.splice(u1 + 1); // the whole sketch is one Undo step
  const out = sketchJSON(f);
  if (!o.keepOpen) { exitSketch(); out.editing = false; }
  return out;
}));
P('editSketch', {
  summary: 'Open a sketch for editing (Edit Sketch, double-click in the tree).', params: [{ name: 'id', type: 'string', required: true, desc: 'Sketch feature id or name' }],
  returns: 'Promise<the sketch, as sim.part.sketch>', example: "await sim.part.editSketch('Sketch1')",
}, serial('sim.part.editSketch', async id => { const full = 'sim.part.editSketch'; noDlg(full); const i = needFeat(full, id); if (S.part.feats[i].t !== 'sketch') fail('BAD_ARG', `${full}: ${id} is not a sketch`); await sketchSolver(); live(); if (editing()) exitSketch(); editSketch(i); return sketchJSON(editing()); }));
P('sketch', {
  summary: 'The sketch being edited (or the one given): entities with coordinates, relations and dimensions, state (under, full, over) and degrees of freedom left.',
  params: [{ name: 'id', type: 'string', desc: 'Sketch id or name (default: the open sketch)' }], returns: "{ id, name, plane, editing, state, dof, entities: [{ id, type, a?, b?, c?, p?, r?, start?, end?, construction? }], relations: [{ id, type, refs, value? }], conflicting?, redundant? } (plane: 'XY' | 'XZ' | 'YZ' or { origin, x, y, normal } on a face; state: 'under' | 'full' | 'over'; dof: degrees of freedom left, null when the sketch is not open; value: dimensions; conflicting, redundant: relation ids that over-define it)", example: 'sim.part.sketch()',
}, id => { if (id) { const f = S.part.feats[needFeat('sim.part.sketch', id)]; if (f.t !== 'sketch') fail('BAD_ARG', `sim.part.sketch: ${id} is not a sketch`); return sketchJSON(f); } return sketchJSON(needSketch('sim.part.sketch')); });
P('sketchAdd', {
  summary: 'Add entities to the open sketch (see addSketch for the entity forms). One Undo step.',
  params: [{ name: 'entities', type: 'object[]', required: true, desc: 'The entities, as sim.part.addSketch takes them: line {a, b}, rect {p1, p2}, circle {c, r}, arc {c, r, start, end} or {p1, p2, mid}, point {p}, slot {p1, p2, width}; construction: true (true or false only); [u, v] in mm. Degenerate ones (two equal points, radius 0, no sweep) are BAD_ARG' }], returns: '[{ id, type }]', example: "const [c] = sim.part.sketchAdd([{ type: 'circle', c: [20, 20], r: 5 }]); // c.id: the new circle's id ('C…')",
}, list => { notBusy('sim.part.sketchAdd'); needSketch('sim.part.sketchAdd'); return addEnts('sim.part.sketchAdd', list); });
P('sketchRelate', {
  summary: 'Add a relation or a dimension to the open sketch (Add Relations, Smart Dimension). Refused when it over-defines the sketch.',
  params: [{ name: 'opts', type: 'object', required: true }, { name: 'opts.type', type: 'string', required: true, desc: 'A relation (coincident, horizontal, vertical, parallel, perpendicular, tangent, equal, symmetric, midpoint, concentric, coradial, collinear, fix) or a dimension (distance, dx, dy, radius, diameter, angle)' }, { name: 'opts.refs', type: 'string[]', required: true, desc: 'The sketch items: entity ids (L1, C5), points (L1.a, L1.b, C5.c, A3.s, A3.e, P4.p), O (origin), H and V (axes)' }, { name: 'opts.value', type: 'number', desc: 'Dimensions: mm or degrees' }],
  returns: '{ id, state, dof }', example: "const [c] = sim.part.sketchAdd([{ type: 'circle', c: [80, 20], r: 5 }]);\nsim.part.sketchRelate({ type: 'diameter', refs: [c.id], value: 12 });",
}, o => { notBusy('sim.part.sketchRelate'); const id = partStep(() => relate('sim.part.sketchRelate', o)); const st = S.pe.st || {}; return { id, state: st.state || null, dof: st.dof ?? null }; });
P('setDimension', {
  summary: 'Change the value of a dimension of the open sketch (Modify box). Refused when the sketch can not take it.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Dimension id (K…) from sim.part.sketch().relations' }, { name: 'value', type: 'number', required: true, desc: 'mm, or degrees for an angle' }],
  returns: '{ id, value, state, dof }', example: "const [c] = sim.part.sketchAdd([{ type: 'circle', c: [20, 40], r: 4 }]);\nconst d = sim.part.sketchRelate({ type: 'radius', refs: [c.id], value: 4 });\nsim.part.setDimension(d.id, 6);",
}, (id, v) => {
  const full = 'sim.part.setDimension'; notBusy(full); const f = needSketch(full), k = f.sk.cons.find(x => x.id === id);
  if (!k || !K.DIMS.has(k.t)) fail('NOT_FOUND', `${full}: no dimension ${id} in the open sketch`);
  dimValue(full, 'value', k.t, v);
  const val = k.t === 'angle' ? K.angleFromShown(k, v) : v;
  if (!listen(() => setDim(id, val))) fail('REFUSED', `${full}: ${said() || 'the sketch can\'t take that value'}`);
  const st = S.pe.st || {}; return { id, value: v, state: st.state || null, dof: st.dof ?? null };
});
P('sketchRemove', {
  summary: 'Delete entities or relations from the open sketch (the relations on a deleted entity go too). One Undo step.',
  params: [{ name: 'ids', type: 'string[]', required: true, desc: 'Entity and relation ids (L1, C5, K12...) from sim.part.sketch()' }], returns: '{ removed: [ids] } (the entities and relations deleted, those that went with them included)', example: "const [c] = sim.part.sketchAdd([{ type: 'circle', c: [70, 40], r: 3 }]);\nsim.part.sketchRemove([c.id]); // → { removed: [c.id] }",
}, ids => {
  const full = 'sim.part.sketchRemove'; notBusy(full); const f = needSketch(full);
  for (const id of ids) if (!K.ent(f.sk, id) && !f.sk.cons.some(k => k.id === id)) fail('NOT_FOUND', `${full}: no ${id} in the open sketch`);
  const had = [...f.sk.ents.map(e => e.id), ...f.sk.cons.map(k => k.id)];
  skEdit(sk => K.remove(sk, ids)); S.pe.sel = [];
  const sk = editing().sk, left = new Set([...sk.ents.map(e => e.id), ...sk.cons.map(k => k.id)]);
  return { removed: had.filter(id => !left.has(id)) };
});
P('exitSketch', {
  summary: 'Close the open sketch (Exit Sketch) and rebuild.', params: [], returns: 'Promise<sim.part.get()>', example: 'await sim.part.exitSketch()',
}, serial('sim.part.exitSketch', async () => { if (editing()) exitSketch(); await settle(); return get(); }));

// ---- features
const FT = ['extrude', 'cut', 'revolve', 'rcut', 'fillet', 'chamfer', 'hole', 'lpattern', 'cpattern', 'mirror'];
const FIELDS = {
  extrude: ['sketch', 'end', 'd', 'flip', 'both', 'face'], cut: ['sketch', 'end', 'd', 'flip', 'both', 'face'],
  revolve: ['sketch', 'axis', 'ang', 'flip', 'mid'], rcut: ['sketch', 'axis', 'ang', 'flip', 'mid'],
  fillet: ['refs', 'r'], chamfer: ['refs', 'd', 'd2'],
  hole: ['face', 'pts', 'holeType', 'dia', 'end', 'depth', 'tip', 'cbDia', 'cbDepth', 'csDia', 'csAng'],
  lpattern: ['feats', 'dir', 'flip', 'n', 'd', 'dir2', 'flip2', 'n2', 'd2'], cpattern: ['feats', 'axis', 'n', 'ang', 'equal'], mirror: ['feats', 'plane'],
};
// The typed fields of each feature: a number with its range (num), or a yes / no field (BOOL: true or false only, bool).
// Checked before the PropertyManager sees them: a value of the wrong type or out of its range is BAD_ARG (the call
// must change), as the PropertyManager's own "Enter a depth above 0" would only say REFUSED.
const SIZE = { gt: 0 }, COUNT = { int: true, min: 1 }, TURN = { gt: 0, max: 360 }, BOOL = 'boolean';
const TYPED = {
  extrude: { d: SIZE, flip: BOOL, both: BOOL }, cut: { d: SIZE, flip: BOOL, both: BOOL },
  revolve: { ang: TURN, flip: BOOL, mid: BOOL }, rcut: { ang: TURN, flip: BOOL, mid: BOOL }, fillet: { r: SIZE }, chamfer: { d: SIZE, d2: { min: 0 } },
  hole: { dia: SIZE, depth: SIZE, tip: { min: 0, lt: 180 }, cbDia: SIZE, cbDepth: SIZE, csDia: SIZE, csAng: { gt: 0, lt: 180 } },
  lpattern: { n: COUNT, d: SIZE, n2: COUNT, d2: SIZE, flip: BOOL, flip2: BOOL }, cpattern: { n: COUNT, ang: TURN, equal: BOOL },
};
// the yes / no fields of every feature, for the API text
export const YES_NO = [...new Set(Object.values(TYPED).flatMap(t => Object.keys(t).filter(k => t[k] === BOOL)))];
// the fields that always have a value, and what goes there: a null for one of them in a patch is BAD_ARG (S9)
const MUST = { sketch: 'a sketch (its id or name, from sim.part.get().features)', end: "an end condition ('blind', 'mid', 'through' or 'upto'; a hole: 'blind' or 'through')", holeType: "a hole type ('simple', 'cbore' or 'csink')",
  axis: "an axis ('H', 'V' or a line id for a revolve; 'X', 'Y', 'Z' or an edge or face for a pattern)", dir: "a direction ('X', 'Y', 'Z' or an edge or face)", plane: "a plane ('XY', 'XZ', 'YZ' or a face)" };
const f0 = kind => `a ${KINDS[kind].title}`;
const must = (kind, k) => MUST[k] || (k === 'face' && kind === 'hole' ? 'a face (from sim.part.faces())' : null);
function patchOf(full, kind, o, pre = 'opts') {
  const p = {}, allowed = FIELDS[kind], typed = TYPED[kind] || {};
  for (const [k, r] of Object.entries(typed)) if (o[k] != null) { if (r === BOOL) bool(full, `${pre}.${k}`, o[k]); else num(full, `${pre}.${k}`, o[k], r); }
  for (const [k, v] of Object.entries(o)) {
    if (k === 'type' || k === 'name') continue;
    if (!allowed.includes(k)) fail('BAD_ARG', `${full}: ${KINDS[kind].title} has no option ${k}. Options: ${allowed.join(', ')}`);
    // null (S9, as C102): in addFeature's opts it is left out (the default applies). In updateFeature's patch a yes /
    // no field given as null is left as it is, a field that always has a value (the sketch, the end condition, an
    // axis, a number...) is BAD_ARG, and an optional one (an extrude's up-to face, a pattern's dir2) is cleared.
    if (v == null) {
      if (pre === 'opts' || typed[k] === BOOL) continue;
      const what = must(kind, k) || (typed[k] ? 'a number' : null);
      if (what) fail('BAD_ARG', `${full}: patch.${k} can not be null: ${f0(kind)} always has one. Give ${what}, or leave ${k} out to keep what it has.`);
      if (k === 'face' || k === 'dir2') { p[k] = null; continue; }
    }
    if (k === 'sketch' || (k === 'axis' && kind.endsWith('revolve')) || (k === 'axis' && kind === 'rcut')) {
      if (k === 'sketch') { const i = needFeat(full, v); const f = S.part.feats[i]; if (f.t !== 'sketch') fail('BAD_ARG', `${full}: ${v} is not a sketch`); p.sketch = f.id; }
      else p.axis = v;
    } else if (k === 'refs') { if (!Array.isArray(v) || !v.length) fail('BAD_ARG', `${full}: refs must list edges or faces`); p.refs = v.map(r => bodyRef(full, r)); }
    else if (k === 'face' || ((k === 'dir' || k === 'dir2' || k === 'axis' || k === 'plane') && typeof v === 'object')) p[k] = bodyRef(full, v, k === 'face' ? ['face'] : null);
    else if (k === 'feats') { if (!Array.isArray(v)) fail('BAD_ARG', `${full}: feats must list feature ids (empty: the whole body)`); p.feats = v.map(id => S.part.feats[needFeat(full, id)].id); }
    else if (k === 'pts') { if (!Array.isArray(v) || !v.every(q => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite))) fail('BAD_ARG', `${full}: pts must be [[x, y, z], ...] points on the hole face (mm)`); p.pts = v.map(q => q.slice()); }
    else if (k === 'holeType') p.type = oneOf(full, 'holeType', v, ['simple', 'cbore', 'csink']);
    else p[k] = v;
  }
  if (p.end != null) oneOf(full, 'end', p.end, kind === 'hole' ? ['blind', 'through'] : ['blind', 'mid', 'through', 'upto']);
  return p;
}
async function finish(full, nameAfter) {
  await previewNow();
  const d = S.pe.dlg;
  { const x = stopErrOf(cur.L, cur.full); if (x) { if (d) cancelFeature(); throw x; } }
  if (d.err) { const e = d.err; cancelFeature(); fail('REFUSED', `${full}: ${e}`); }
  const fid = d.f.id, edit = d.fi >= 0;
  if (!listen(() => okFeature())) { cancelFeature(); fail('REFUSED', `${full}: ${said() || 'the feature was not made'}`); }
  const f = edit ? S.part.feats.find(x => x.id === fid) : S.part.feats[S.part.feats.length - 1];
  if (nameAfter && f) f.name = nameAfter;
  await settle();
  return featJSON(f);
}
P('addFeature', {
  summary: "Make a feature through its PropertyManager (the ribbon buttons): extrude (Extruded Boss/Base), cut (Extruded Cut), revolve, rcut (Revolved Cut), fillet, chamfer, hole (Hole Wizard), lpattern, cpattern, mirror. Options are the PropertyManager's fields: extrude/cut { sketch, end: 'blind'|'mid'|'through'|'upto', d (mm), flip, both, face }, revolve/rcut { sketch, axis: 'H'|'V'|line id, ang (°), flip, mid }, fillet { refs, r }, chamfer { refs, d, d2 }, hole { face, pts: [[x, y, z]], holeType: 'simple'|'cbore'|'csink', dia, end: 'blind'|'through', depth, tip, cbDia, cbDepth, csDia, csAng }, lpattern { feats, dir: 'X'|'Y'|'Z'|edge/face, flip, n, d, dir2, flip2, n2, d2 }, cpattern { feats, axis: 'X'|'Y'|'Z'|edge/face, n, ang, equal }, mirror { feats, plane: 'XY'|'XZ'|'YZ'|face }. Faces and edges: refs from sim.part.faces()/edges() (they are found again after a rebuild), or { face: i } / { edge: i } (an index into the current solid's faces() / edges(): indices change when the solid changes). A value out of its range (d, r, dia, depth not above 0; ang not in 0..360; n not a whole number ≥ 1), or a yes / no field (" + YES_NO.join(', ') + ") that is not true or false (the string 'false' too), is BAD_ARG before the PropertyManager opens. The preview is built first; a feature the kernel can not make with these values throws REFUSED with the kernel's reason and is not added.",
  params: [{ name: 'opts', type: 'object', required: true, desc: 'type plus the options of that feature' }],
  returns: 'Promise<{ id, name, type, suppressed, ok, error?, warning? }> (as sim.part.get().features lists it)',
  example: "await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });\nconst top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];\nawait sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[20, 20, 10]], dia: 6, end: 'through' });",
}, serial('sim.part.addFeature', async o => {
  const full = 'sim.part.addFeature';
  const kind = oneOf(full, 'opts.type', o.type, FT), name = nameArg(full, 'opts.name', o.name);
  noDlg(full); await settle();
  const patch = patchOf(full, kind, o);
  listen(() => newFeature(kind));
  if (!S.pe.dlg) fail('REFUSED', `${full}: ${said() || 'the feature could not start'}`);
  S.pe.dlg.pick = null;
  setDraft(patch); S.pe.dlg.pick = null;
  return finish(full, name);
}));
P('updateFeature', {
  summary: 'Change a feature (Edit Feature): the same options as addFeature (type, if given, must be the feature\'s own: a feature\'s type can not change, BAD_ARG). The tree rolls back to it while it is edited, then everything after it is rebuilt. A field given as null: a yes / no field is left as it is; an optional one is cleared (an extrude\'s up-to face, a pattern\'s dir2: Direction 2 off); one the feature always has (sketch, end, axis, dir, plane, holeType, a hole\'s face, a number) is BAD_ARG.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Feature id or name' }, { name: 'patch', type: 'object', required: true, desc: 'The options to change, as addFeature takes them' }],
  returns: 'Promise<feature> (as sim.part.get().features lists it)', example: "await sim.part.updateFeature('Boss-Extrude1', { d: 25 })",
}, serial('sim.part.updateFeature', async (id, o) => {
  const full = 'sim.part.updateFeature'; noDlg(full); await settle();
  const i = needFeat(full, id), f = S.part.feats[i]; if (f.t === 'sketch') fail('BAD_ARG', `${full}: ${id} is a sketch: use sim.part.editSketch`);
  const kind = kindOf(f); if (!FIELDS[kind]) fail('BAD_ARG', `${full}: ${f.name} can't be edited here`);
  // a feature keeps its type (C106): patch.type may only repeat it (null: left out)
  if (o.type != null && o.type !== kind) fail('BAD_ARG', `${full}: patch.type can not change a feature's type (${f.name} is ${/^[aeio]/.test(kind) ? 'an' : 'a'} ${kind}, not ${shown(o.type)}): delete it (sim.part.removeFeature) and add a new one with sim.part.addFeature, or leave type out`);
  const patch = patchOf(full, kind, o, 'patch'), name = nameArg(full, 'patch.name', o.name);
  editFeature(i); S.pe.dlg.pick = null; setDraft(patch); S.pe.dlg.pick = null;
  return finish(full, name);
}));
P('removeFeature', {
  summary: 'Delete a feature or sketch. children: also the features that use it (as Delete all in the confirm dialog); otherwise they stay and show an error.',
  params: [{ name: 'id', type: 'string', required: true }, { name: 'opts', type: 'object' }, { name: 'opts.children', type: 'boolean', desc: 'Also delete the features that use it (Delete all)' }],
  returns: 'Promise<{ removed: [ids] }> (resolved once the part is rebuilt)', example: "const s2 = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'circle', c: [0, 0], r: 5 }] });\nawait sim.part.removeFeature(s2.id, { children: true });",
}, serial('sim.part.removeFeature', async (id, o = {}) => {
  const full = 'sim.part.removeFeature'; noDlg(full);
  const had = S.part.feats.map(f => f.id); deleteFeature(needFeat(full, id), { children: !!o.children }); await settle();
  return { removed: had.filter(x => !S.part.feats.some(f => f.id === x)) };
}));
P('cancel', {
  summary: 'Close an open feature PropertyManager without making its feature (✕, Esc).', params: [], returns: 'boolean: whether one was open', example: 'sim.part.cancel()',
}, () => { notBusy('sim.part.cancel'); if (!S.pe.dlg) return false; cancelFeature(); return true; });
P('rebuild', {
  summary: 'Rebuild the part on the CAD kernel and wait for it.', params: [], returns: 'Promise<sim.part.get()>', example: 'await sim.part.rebuild()',
}, serial('sim.part.rebuild', async () => { await rebuild(); await settle(); return get(); }));
P('exportStep', {
  summary: 'Export STEP: the solid as STEP text (what Export STEP saves). Failed features are left out (bad counts them).',
  params: [], returns: 'Promise<{ text, bad }>', example: 'const { text } = await sim.part.exportStep();',
}, serial('sim.part.exportStep', async () => { await settle(); const r = await listenAsync(() => exportStep({ save: false })); if (!r || typeof r !== 'object') fail('REFUSED', `sim.part.exportStep: ${said() || 'no solid'}`); return r; }));
