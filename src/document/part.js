// Part environment: a workspace for modeling one part from sketches and features, as in SolidWorks'
// part files. The production line stays loaded underneath (hidden) and comes back on close.
//
// S.part is the part document {app, kind:'part', v, name, feats:[...], n}. A sketch feature is
// {id:'F1', t:'sketch', name:'Sketch1', plane:'XY'|'XZ'|'YZ'|{o,x,y,n}, sk}.
// S.pe is the editing state: {fi (feature being edited, -1 for none), tool, sel:[refs], pend, hover,
// st (last solve), free (Set of free refs), es (entity states), undo:[], redo:[], plane (picked plane)}.
import { S, bump, capUndo, hist, reapHolds } from '../core/state.js';
import { KEYPART, store } from '../core/storage.js';
import { $ } from '../core/util.js';
import { gcsInit, gcsReady, solve, freeParts, entState } from '../cad/gcs.js';
import { newSketch, clone, constrain, remove } from '../cad/sketch.js';
import { toast } from '../ui/dialogs.js';
import { mateCancel } from '../ui/mate-manager.js';
import { resetSim } from './playback.js';
import { locked } from './query.js';
import { partHooks } from './part-hooks.js';

export const emptyPart = (name = 'Part1') => ({ app: 'vsim3d', kind: 'part', v: 1, name, feats: [], n: 0 });
const pe0 = () => ({ fi: -1, tool: 'select', sel: [], pend: null, hover: null, st: null, free: new Set(), es: {}, undo: [], redo: [], plane: null, planeFace: null, full: null, dlg: null, bsel: [], bhov: null, busy: 0 });

// The sketch solver's wasm sits in the page as base64 until the first sketch needs it.
let gcsP = null;
export function sketchSolver() {
  if (gcsReady()) return Promise.resolve();
  if (!gcsP) {
    const el = $('#planegcs-wasm'), b64 = el ? el.textContent.trim() : '';
    if (!b64 || b64.startsWith('/*')) return Promise.reject(new Error('The sketch solver is not in this page'));
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    gcsP = gcsInit(u).then(() => { });
  }
  return gcsP;
}

export function openPart(doc) {
  if (locked()) resetSim();
  if (S.mate) mateCancel();
  const d = doc || store.get(KEYPART);
  S.part = fixPart(d) || emptyPart();
  S.pe = pe0();
  S.mode = 'part';
  document.body.classList.add('part');
  reapHolds();
  partHooks.enter();
  sketchSolver().then(() => { for (const f of S.part.feats) if (f.t === 'sketch') solve(f.sk); partHooks.redraw(); }).catch(e => toast('The sketch solver could not start: ' + e.message));
  if (S.part.feats.some(f => f.t !== 'sketch')) partHooks.rebuild();
  partHooks.redraw();
}
export function closePart() {
  if (S.mode !== 'part') return;
  if (S.pe.dlg) { S.pe.dlg = null; S.pe.prev = S.pe.base = null; }
  if (S.pe.fi >= 0) exitSketch();
  persistPart(true);
  const E = S.partEdit;
  S.mode = E ? 'design' : 'line'; S.pe = null;
  reapHolds();
  document.body.classList.remove('part', 'pedit');
  partHooks.leave();
  // a part edited from an assembly or a library component goes back there; the Part environment's own
  // part is left as it was
  if (E) { const p = S.part; S.partEdit = null; S.part = E.prev; E.done(p); }
}
// Edit a part of the assembly or the library component open in the designer: the Part environment opens
// on it, and done(part) gets the edited part when it closes (Back).
export function editPart(doc, done) {
  if (S.mode !== 'design' || S.partEdit) return false;
  S.partEdit = { done, prev: S.part || null };
  openPart(doc);
  document.body.classList.add('pedit');
  return true;
}
export function newPart() { pushPartUndo(); S.part = emptyPart(); S.pe = { ...pe0(), undo: S.pe.undo, redo: [] }; reapHolds(); persistPart(); partHooks.redraw(); }
export function fixPart(d) {
  if (!d || d.kind !== 'part' || !Array.isArray(d.feats)) return null;
  const p = { ...emptyPart(String(d.name || 'Part1')), ...d };
  p.feats = d.feats.filter(f => f && f.t && f.id);
  for (const f of p.feats) if (f.t === 'sketch' && (!f.sk || !Array.isArray(f.sk.ents))) f.sk = newSketch();
  return p;
}

let saveT;
export function persistPart(now) {
  bump();
  clearTimeout(saveT);
  const w = () => { if (S.part && !S.partEdit) store.set(KEYPART, S.part); }; // a part being edited from a design is not the Part environment's own
  if (now) w(); else saveT = setTimeout(w, 300);
}
// Undo and redo inside the Part environment keep snapshots of the whole part.
export function pushPartUndo() { partHooks.beforePush(); const P = S.pe; P.undo.push(JSON.stringify(S.part)); capUndo(P.undo); P.redo.length = 0; }
export function partUndo(redo) {
  const P = S.pe, from = redo ? P.redo : P.undo, to = redo ? P.undo : P.redo;
  if (!from.length) return;
  hist.back++; to.push(JSON.stringify(S.part)); S.part = JSON.parse(from.pop());
  // the sketch being edited may be gone (undo past its creation) or another feature may sit at its place now
  const gone = P.fi >= 0 && (!S.part.feats[P.fi] || S.part.feats[P.fi].t !== 'sketch');
  if (gone) { P.fi = -1; P.tool = 'select'; }
  P.sel = []; P.pend = null; P.dlg = null; P.prev = P.base = null; P.bsel = []; P.tsel = null;
  reapHolds();
  resolve(); persistPart(); partHooks.rebuild();
  if (gone) partHooks.exitSketch(); else partHooks.redraw();
}

export const editing = () => S.pe && S.pe.fi >= 0 ? S.part.feats[S.pe.fi] : null;
const nextName = (pre) => { let i = 1; while (S.part.feats.some(f => f.name === pre + i)) i++; return pre + i; };

// Start a new sketch on a plane ('XY', 'XZ', 'YZ' or a face frame {o, x, y, n}; face is the signature
// of the flat face it sits on, so the sketch can follow that face when the body changes).
export function startSketch(plane, face) {
  if (!gcsReady()) { sketchSolver().then(() => startSketch(plane, face)); return; }
  pushPartUndo();
  const f = { id: 'F' + (++S.part.n), t: 'sketch', name: nextName('Sketch'), plane, sk: newSketch() };
  if (face) f.face = face;
  S.pe.bsel = []; S.pe.planeFace = null;
  S.part.feats.push(f);
  S.pe.fi = S.part.feats.length - 1; S.pe.tool = 'line'; S.pe.sel = []; S.pe.pend = null;
  reapHolds();
  resolve(); persistPart(); partHooks.enterSketch(f);
}
export function editSketch(fi) {
  const f = S.part.feats[fi]; if (!f || f.t !== 'sketch') return;
  if (!gcsReady()) { sketchSolver().then(() => editSketch(fi)); return; }
  S.pe.fi = fi; S.pe.tool = 'select'; S.pe.sel = []; S.pe.pend = null;
  reapHolds();
  resolve(); partHooks.enterSketch(f);
}
export function exitSketch() {
  if (S.pe.fi < 0) return;
  S.pe.fi = -1; S.pe.sel = []; S.pe.pend = null; S.pe.tool = 'select';
  reapHolds();
  persistPart(); partHooks.rebuild(); partHooks.exitSketch();
}
// The features that use feature fi, directly or through another one: an extrude or revolve of its
// sketch, a pattern or mirror that copies it. Their indices, in order.
export function childFeatures(fi) {
  const feats = S.part.feats; if (!feats[fi]) return [];
  const gone = new Set([feats[fi].id]), out = [];
  for (let i = fi + 1; i < feats.length; i++) {
    const f = feats[i];
    if (gone.has(f.sketch) || (f.feats || []).some(id => gone.has(id))) { gone.add(f.id); out.push(i); }
  }
  return out;
}
// Delete feature fi; with children, also the features that use it (one step to undo).
export function deleteFeature(fi, { children = false } = {}) {
  if (!S.part.feats[fi]) return;
  pushPartUndo();
  const del = [fi, ...(children ? childFeatures(fi) : [])].sort((a, b) => b - a);
  for (const i of del) {
    if (S.pe.fi === i) { S.pe.fi = -1; S.pe.sel = []; partHooks.exitSketch(); }
    else if (S.pe.fi > i) S.pe.fi--;
    S.part.feats.splice(i, 1);
  }
  persistPart(); partHooks.rebuild(); partHooks.redraw();
}
export function renameFeature(fi, name) { const f = S.part.feats[fi]; if (!f || !name.trim()) return; pushPartUndo(); f.name = name.trim(); persistPart(); partHooks.redraw(); }

// Solve the sketch being edited and work out what is still free.
export function resolve(drag) {
  const f = editing(); if (!f || !gcsReady()) return null;
  const st = solve(f.sk, drag);
  S.pe.st = st;
  if (!drag) { S.pe.free = st.state === 'under' ? freeParts(f.sk, st.dof) : new Set(); S.pe.es = entState(f.sk, S.pe.free); f.state = st.state; }
  return st;
}

// Changes to the sketch being edited: run fn(sk), solve, save and redraw. Returns fn's result.
export function skEdit(fn, { undo = true } = {}) {
  const f = editing(); if (!f) return;
  if (undo) pushPartUndo();
  const r = fn(f.sk);
  resolve(); persistPart(); partHooks.redraw();
  return r;
}
// Adds a relation or dimension to the selection. A dimension may take its value from the geometry.
export function addRelation(t, refs, v, o) {
  return skEdit(sk => constrain(sk, t, refs, v, o));
}
export function deleteSel() {
  const P = S.pe, ids = P.sel.filter(r => !r.includes('.') && r !== 'O' && r !== 'H' && r !== 'V');
  const pts = P.sel.filter(r => r.includes('.') && !r.startsWith('H.') && !r.startsWith('V.'));
  if (!ids.length && !pts.length) return;
  // a point entity goes with its point; other points are not deleted on their own
  skEdit(sk => remove(sk, [...ids, ...pts.filter(r => r.endsWith('.p')).map(r => r.split('.')[0])]));
  P.sel = [];
  partHooks.redraw();
}
export function setDim(cid, v) {
  if (!Number.isFinite(v)) return false;
  const f = editing(); if (!f) return false;
  const k = f.sk.cons.find(x => x.id === cid); if (!k) return false;
  if (k.t !== 'angle' && v <= 0 && k.t !== 'dx' && k.t !== 'dy') { toast('Enter a size above 0'); return false; }
  const before = clone(f.sk);
  pushPartUndo(); k.v = v;
  const st = resolve();
  if (!st || !st.ok) { f.sk = before; S.pe.undo.pop(); resolve(); toast('The sketch can\'t take that value'); partHooks.redraw(); return false; }
  persistPart(); partHooks.redraw();
  return true;
}
