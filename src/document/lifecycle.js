// Document lifecycle: load, save to storage, undo and redo, and re-solving mates after a change.
import { S, bump, capUndo, hist, redoS, run, undoS } from '../core/state.js';
import { KEY, KEYASM, KEYDRAFT, store } from '../core/storage.js';
import { kickMeshes } from './cad-src.js';
import { $ } from '../core/util.js';
import { dofAll } from '../mates/dof-free.js';
import { applyFollow, captureFollow } from '../mates/dof.js';
import { setWorld } from '../mates/geometry.js';
import { activeMates, subById, subItems } from '../mates/sub.js';
import { solveMates } from '../mates/solver.js';
import { anchorDriver, refParts } from '../simulation/mechanism.js';
import { dropOrphanAddrs } from '../simulation/prog.js';
import { toast } from '../ui/dialogs.js';
import { repane } from '../ui/properties.js';
import { ui } from '../ui/ribbon.js';
import { world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';
import { view } from '../viewport/views.js';
import { item, locked } from './query.js';

let saveT;
export function persist() {
  bump();
  clearTimeout(saveT);
  // the designer keeps its component as a draft, so the production line saved under KEY stays as it is
  const k = S.mode !== 'design' ? KEY : S.design && S.design.env === 'asm' ? KEYASM : KEYDRAFT;
  if (k === KEYDRAFT && S.doc.lib) return; // a library component being edited is only kept when it is saved
  const now = () => S.mode !== 'design' ? KEY : S.design && S.design.env === 'asm' ? KEYASM : KEYDRAFT;
  saveT = setTimeout(() => { if (!locked() && now() === k) store.set(k, k === KEY ? { ...S.doc, demo: S.isDemo ? 1 : 0 } : S.doc) }, 300);
}
export function pushUndo() { undoS.push(JSON.stringify(S.doc)); capUndo(undoS); redoS.length = 0; S.isDemo = false; }
// The mates that over defined the assembly last time stay out of the next solve while the mates, the fixed
// parts, the suppressed components and the sub-assemblies are the same (after a drag, a move or an undo of
// one), so they aren't tried again on every change.
let lastSig = '', lastRed = new Set();
// called before every solve (the exploded view collapses: the solver reads the parts where they are drawn)
export const beforeSolve = [];
export function solveNow(opt) {
  for (const f of beforeSolve) f();
  if (locked() || !S.doc) return;
  if (!opt) {
    // everything the solve works from: the mates it solves (activeMates: without suppressed mates and
    // components, with rigid sub-assemblies as locks), the mates of the file and the fixed components. A
    // Dissolve, Make Flexible or Suppress changes it, so a mate red only because of them is tried again.
    const sig = JSON.stringify([S.doc.mates, activeMates(S.doc).filter(m => m.virt).map(m => [m.id, m.rel]), S.doc.items.filter(i => i.fixed && !i.sup).map(i => i.id), S.doc.items.filter(i => i.sup).map(i => i.id), (S.doc.subs || []).map(s => [s.id, s.flex ? 1 : 0, s.anchor || ''])]);
    opt = sig === lastSig && lastRed.size ? { skip: lastRed } : {};
    S.mres = solveMates(world, S.doc, 12, opt);
    lastSig = sig; lastRed = new Set(Object.entries(S.mres).filter(([, r]) => r.over).map(([id]) => id));
  } else S.mres = solveMates(world, S.doc, 12, opt);
  if (S.mode === 'design') for (const d of S.doc.drivers || []) anchorDriver(d, world.rt.get(d.part)?.g.matrix); // motions stay on their parts
  S.dof = S.mode === 'design' ? dofAll(world, S.doc) : {};
}
// Fully defined components ride along with the part they are mated to while it is moved by hand.
// followStart(id) before the move, followApply() after each step of it, followEnd() when it ends.
let fol = null, lead = null, good = null;
const poses = () => new Map(S.doc.items.map(i => [i.id, world.rt.get(i.id)?.g.matrix.clone()]).filter(e => e[1]));
export function followStart(id) { lead = id || null; good = S.doc ? poses() : null; fol = locked() || !S.doc ? null : captureFollow(world, S.doc, id, S.mres); grp = locked() || !S.doc ? null : floatGroup(id); }
export function followApply() { if (!fol || !fol.length) return; world.root.updateMatrixWorld(true); applyFollow(world, fol); }
export function followEnd() { fol = null; lead = null; good = null; grp = null; }
// A floating group (components mated together, none of them fixed) moved by its base goes along as one body
// before its mates are solved, as a floating sub-assembly does in SolidWorks: turning a gearbox whose
// housing floats turns its gears with it instead of leaving them where they were (they keep their angle in
// the housing). Returns [{ id, rel }] (pose relative to the lead), or null when the group holds on to a
// fixed part (then the mates alone decide where the others go).
let grp = null;
function floatGroup(id) {
  if (S.mode !== 'design' || !id || !item(id)) return null;
  // the other components of a rigid sub-assembly always come along (it moves as one body)
  const lead = item(id), rs = lead.sub && subById(S.doc, lead.sub);
  const sib = rs && !rs.flex ? subItems(S.doc, rs.id).filter(i => i.id !== id && !i.sup).map(i => i.id) : [];
  const grp = floatGroup0(id);
  if (grp || !sib.length) return grp;
  world.root.updateMatrixWorld(true);
  const inv = world.rt.get(id).g.matrixWorld.clone().invert();
  return sib.filter(x => world.rt.get(x)).map(x => ({ id: x, rel: inv.clone().multiply(world.rt.get(x).g.matrixWorld) }));
}
function floatGroup0(id) {
  const adj = new Map(), link = (a, b) => { if (a === b) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); (adj.get(b) || adj.set(b, new Set()).get(b)).add(a); };
  for (const m of activeMates(S.doc)) { const ids = ['a', 'b', 'c', 'd'].map(k => m[k] && m[k].id).filter(Boolean); for (const x of ids) for (const y of ids) link(x, y); }
  const seen = new Set([id]), q = [id];
  while (q.length) for (const nb of adj.get(q.shift()) || []) if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
  if (seen.size < 2 || [...seen].some(x => { const it = item(x); return !it || it.fixed; })) return null;
  // only when the part moved is the group's base (its first part, which the others hang from, as the first
  // part of a sub-assembly) or is fully defined on it: a gear or a slider moved by hand moves inside the group
  const D = S.dof && S.dof[id];
  if (refParts(S.doc).ref.get(id) != null && !(D && D.n === 0)) return null;
  const L = world.rt.get(id); if (!L) return null;
  world.root.updateMatrixWorld(true);
  const inv = L.g.matrixWorld.clone().invert();
  const depth = x => { let k = 0; for (let it = item(x); it && it.parent && k < 64; it = item(it.parent.id)) k++; return k; };
  return [...seen].filter(x => x !== id && world.rt.get(x)).sort((a, b) => depth(a) - depth(b)).map(x => ({ id: x, rel: inv.clone().multiply(world.rt.get(x).g.matrixWorld) }));
}
function groupApply() {
  if (!grp || !grp.length || !lead) return;
  const L = world.rt.get(lead); if (!L) return;
  world.root.updateMatrixWorld(true);
  for (const c of grp) { const r = world.rt.get(c.id), it = item(c.id); if (!r || !it) continue; setWorld(r.g, L.g.matrixWorld.clone().multiply(c.rel)); world.readBack(it, true); }
  world.root.updateMatrixWorld(true);
}
// Solve after a hand move of the component being moved, with its followers kept with it before and after the solve.
// In the part designer the moved part is held where the hand put it and the parts mated to it come along
// (as when dragging in SolidWorks); only when its mates can't hold there does it go back to where they allow.
export function solveMoved() {
  groupApply();
  followApply();
  // mates already red stay out of the way: a drag doesn't try to satisfy them again
  const red = new Set(Object.entries(S.mres || {}).filter(([, r]) => !r.ok).map(([id]) => id));
  if (S.mode === 'design' && lead && item(lead) && !item(lead).fixed) {
    solveNow({ hold: lead, quick: true, skip: red });
    if (Object.entries(S.mres).some(([id, r]) => !r.ok && !red.has(id) && r.why !== 'missing')) solveNow({ quick: true, skip: red });
  } else solveNow(red.size ? { quick: true, skip: red } : undefined);
  followApply();
  // A move the mates can't follow (a mate that held would break) is refused, as SolidWorks refuses the drag:
  // everything goes back to the last place where the mates held.
  if (S.mode === 'design' && good && Object.entries(S.mres).some(([id, r]) => !r.ok && !red.has(id) && r.why !== 'missing')) {
    for (const it of S.doc.items) { const M = good.get(it.id), r = world.rt.get(it.id); if (M && r) { M.decompose(r.g.position, r.g.quaternion, r.g.scale); r.g.updateMatrix(); world.readBack(it, true); } }
    world.root.updateMatrixWorld(true);
    solveNow({ quick: true, skip: red });
  } else if (good) good = poses();
}
// One-shot hand move: fn() changes component id, then followers come along and mates are solved.
// Returns false, and says so unless quiet, when the mates put the component straight back where it was.
export function carry(id, fn, quiet = false) {
  const r = world.rt.get(id), before = r && r.g.matrixWorld.clone();
  followStart(id); fn(); world.root.updateMatrixWorld(true);
  const asked = r && !r.g.matrixWorld.equals(before);
  solveMoved(); followEnd();
  if (asked && r.g.matrixWorld.elements.every((v, i) => Math.abs(v - before.elements[i]) < 1e-6)) {
    const it = item(id); if (!quiet) toast(`${it ? it.name : 'The component'} can't move that way: its mates hold it there`); return false;
  }
  return true;
}
// called when another document is loaded (a PropertyManager that shows results of the last one closes)
export const onLoad = [];
export function loadDoc(doc, { fit = true } = {}) {
  for (const f of onLoad) f();
  run.gen++;
  if (!Array.isArray(doc.mates)) doc.mates = [];
  if (S.mode === 'design' && !Array.isArray(doc.drivers)) doc.drivers = [];
  S.doc = doc; world.doc = doc; bump(); world.resetSim(); run.snap0 = null; run.follow = null; S.play = false; S.mate = null; S.mc = null;
  world.rebuild(); world.setFov(!!S.set.fov); solveNow();
  if (S.sel && !item(S.sel)) S.sel = null;
  $('#title').value = doc.title || '';
  refreshGizmo(); ui(); repane();
  if (fit) view('iso');
  meshes(fit);
}
// Parts from the CAD kernel are drawn once the worker has built them: draw again then (and fit the view
// if the document was just opened).
function meshes(fit) { kickMeshes(() => { world.rebuild(); world.setFov(!!S.set.fov); solveNow(); refreshGizmo(); ui(); repane(); if (fit) view('iso'); }); }
export function changed(rebuild = true) {
  bump();
  if (!Array.isArray(S.doc.mates)) S.doc.mates = [];
  // a PLC address goes with its signal at once, in the same Undo step: a deleted component's, the RET / OPEN coil's
  // of a valve made single solenoid (prog.js dropOrphanAddrs; Undo brings it back from the snapshot)
  if (S.doc.prog && S.doc.prog.addr && Array.isArray(S.doc.items)) dropOrphanAddrs(S.doc.items, S.doc.prog);
  if (rebuild) { world.rebuild(); world.setFov(!!S.set.fov); }
  solveNow();
  if (S.sel && !item(S.sel)) S.sel = null;
  refreshGizmo(); ui(); repane(); persist();
  meshes(false);
}
export function undo() { if (locked()) return lockMsg(); if (S.mate) return toast('A mate is being created. Click OK or Cancel first.'); if (!undoS.length) return toast('Nothing to undo'); hist.back++; redoS.push(JSON.stringify(S.doc)); S.doc = JSON.parse(undoS.pop()); world.doc = S.doc; changed(); }
export function redo() { if (locked()) return lockMsg(); if (S.mate) return; if (!redoS.length) return; hist.back++; undoS.push(JSON.stringify(S.doc)); S.doc = JSON.parse(redoS.pop()); world.doc = S.doc; changed(); }
export function lockMsg() { toast('Simulation in progress. Click Reset (Home) to edit.'); }
