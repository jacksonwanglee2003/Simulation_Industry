// Document lifecycle: load, save to storage, undo and redo, and re-solving mates after a change.
import { S, redoS, run, undoS } from '../core/state.js';
import { KEY, KEYASM, KEYDRAFT, store } from '../core/storage.js';
import { kickMeshes } from './cad-src.js';
import { $ } from '../core/util.js';
import { dofAll } from '../mates/dof-free.js';
import { applyFollow, captureFollow } from '../mates/dof.js';
import { solveMates } from '../mates/solver.js';
import { toast } from '../ui/dialogs.js';
import { repane } from '../ui/properties.js';
import { ui } from '../ui/ribbon.js';
import { world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';
import { view } from '../viewport/views.js';
import { item, locked } from './query.js';

let saveT;
export function persist() {
  clearTimeout(saveT);
  // the designer keeps its component as a draft, so the production line saved under KEY stays as it is
  const k = S.mode !== 'design' ? KEY : S.design && S.design.env === 'asm' ? KEYASM : KEYDRAFT;
  if (k === KEYDRAFT && S.doc.lib) return; // a library component being edited is only kept when it is saved
  const now = () => S.mode !== 'design' ? KEY : S.design && S.design.env === 'asm' ? KEYASM : KEYDRAFT;
  saveT = setTimeout(() => { if (!locked() && now() === k) store.set(k, k === KEY ? { ...S.doc, demo: S.isDemo ? 1 : 0 } : S.doc) }, 300);
}
export function pushUndo() { undoS.push(JSON.stringify(S.doc)); if (undoS.length > 120) undoS.shift(); redoS.length = 0; S.isDemo = false; }
export function solveNow(opt) { if (locked() || !S.doc) return; S.mres = solveMates(world, S.doc, 12, opt); S.dof = S.mode === 'design' ? dofAll(world, S.doc) : {}; }
// Fully defined components ride along with the part they are mated to while it is moved by hand.
// followStart(id) before the move, followApply() after each step of it, followEnd() when it ends.
let fol = null, lead = null;
export function followStart(id) { lead = id || null; fol = locked() || !S.doc ? null : captureFollow(world, S.doc, id, S.mres); }
export function followApply() { if (!fol || !fol.length) return; world.root.updateMatrixWorld(true); applyFollow(world, fol); }
export function followEnd() { fol = null; lead = null; }
// Solve after a hand move of the component being moved, with its followers kept with it before and after the solve.
// In the part designer the moved part is held where the hand put it and the parts mated to it come along
// (as when dragging in SolidWorks); only when its mates can't hold there does it go back to where they allow.
export function solveMoved() {
  followApply();
  if (S.mode === 'design' && lead && item(lead) && !item(lead).fixed) {
    solveNow({ hold: lead, quick: true });
    if (Object.values(S.mres).some(r => !r.ok && r.why !== 'missing')) solveNow();
  } else solveNow();
  followApply();
}
// One-shot hand move: fn() changes component id, then followers come along and mates are solved.
export function carry(id, fn) { followStart(id); fn(); world.root.updateMatrixWorld(true); solveMoved(); followEnd(); }
export function loadDoc(doc, { fit = true } = {}) {
  if (!Array.isArray(doc.mates)) doc.mates = [];
  if (S.mode === 'design' && !Array.isArray(doc.drivers)) doc.drivers = [];
  S.doc = doc; world.doc = doc; world.resetSim(); run.snap0 = null; run.follow = null; S.play = false; S.mate = null;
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
  if (!Array.isArray(S.doc.mates)) S.doc.mates = [];
  if (rebuild) { world.rebuild(); world.setFov(!!S.set.fov); }
  solveNow();
  if (S.sel && !item(S.sel)) S.sel = null;
  refreshGizmo(); ui(); repane(); persist();
  meshes(false);
}
export function undo() { if (locked()) return lockMsg(); if (S.mate) return toast('A mate is being created. Click OK or Cancel first.'); if (!undoS.length) return toast('Nothing to undo'); redoS.push(JSON.stringify(S.doc)); S.doc = JSON.parse(undoS.pop()); world.doc = S.doc; changed(); }
export function redo() { if (locked()) return lockMsg(); if (S.mate) return; if (!redoS.length) return; undoS.push(JSON.stringify(S.doc)); S.doc = JSON.parse(redoS.pop()); world.doc = S.doc; changed(); }
export function lockMsg() { toast('Simulation in progress. Click Reset (Home) to edit.'); }
