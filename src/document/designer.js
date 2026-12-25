// Library environment (the Component Designer): a workspace of its own for putting a component together
// from an assembly, a STEP file or parts, mating it, giving its free degrees of freedom motion and saving
// it to the component library.
// Opening it puts the production line aside (with its undo history) and brings it back on close.
// The component being designed is kept as a draft in the browser until it is saved to the library.
import { S, capUndo, redoS, run, undoS } from '../core/state.js';
import { KEYASM, KEYDRAFT, store } from '../core/storage.js';
import { $ } from '../core/util.js';
import * as THREE from 'three';
import { fixDef, fixMeta } from '../equipment/catalog.js';
import { featWorld } from '../mates/features.js';
import { dofSum } from '../mates/sub.js';
import { thumbnail } from '../viewport/thumbnail.js';
import { world } from '../viewport/scene.js';
import { toast } from '../ui/dialogs.js';
import { renderLib } from '../ui/library.js';
import { blockedMotions } from '../ui/part-editor.js';
import { mateCancel } from '../ui/mate-manager.js';
import { libError, libGet, libList, libSave, libUseSrcs } from './library.js';
import { loadDoc, persist } from './lifecycle.js';
import { resetSim } from './playback.js';
import { locked } from './query.js';

export const emptyComponent = (title = 'New component') => ({ app: 'vsim3d', kind: 'component', v: 1, title, items: [], mates: [], drivers: [] });
const asComponent = (d, title, lib, meta) => { const m = fixMeta(meta || d.meta); return { ...emptyComponent(title), ...fixDef(d), ...(Object.keys(m).length ? { meta: m } : {}), ...(lib ? { lib } : {}) }; };

// Open the designer: on a library component (Edit), on a given component, or on the last draft.
export function openDesigner({ lib, comp } = {}) {
  if (locked()) resetSim();
  if (S.mate) mateCancel();
  let doc;
  if (lib) { const e = libGet(lib); if (!e) return toast('That component is no longer in the library'); libUseSrcs(e); doc = asComponent(e.def, e.name, e.id, e.meta); }
  else if (comp) doc = asComponent(comp, comp.title || 'Component', comp.lib);
  else { const d = store.get(KEYDRAFT); doc = d && Array.isArray(d.items) && d.items.length ? asComponent(d, d.title || 'New component', d.lib) : emptyComponent(); }
  enterDesign('comp');
  loadDoc(doc); persist();
  toast(lib ? `Editing ${doc.title} · Save to Library to keep the changes` : doc.items.length ? `Continuing ${doc.title} · click New to start over` : 'Library · Open an assembly or STEP file, or insert parts from the left');
}
// Put the line aside (with its undo history) and switch to one of the designer's environments:
// 'comp' (Component Designer) or 'asm' (Assembly). Switching between them keeps the line put aside.
export function enterDesign(env) {
  if (S.mode !== 'design') S.design = { line: S.doc, sel: S.sel, isDemo: S.isDemo, undo: undoS.splice(0), redo: redoS.splice(0), tab: S.tab, env };
  else { keepDraft(); undoS.length = 0; redoS.length = 0; S.design.env = env; }
  S.mode = 'design'; S.sel = null; S.isDemo = false; S.tab = 'prop';
  document.body.classList.add('design');
  document.body.classList.toggle('asm', env === 'asm');
  renderLib();
}
export const draftKey = () => S.design && S.design.env === 'asm' ? KEYASM : KEYDRAFT;
// The document open in the designer, kept as its environment's draft (a library component being edited is not).
// An assembly is kept even when it is empty (it is still the assembly last worked on: its title, a new one);
// an empty component is not (the Library environment then starts on an empty component anyway).
function keepDraft() { if (S.doc && (S.doc.items.length || draftKey() === KEYASM) && !S.doc.lib) store.set(draftKey(), JSON.parse(JSON.stringify(S.doc))); }
export function closeDesigner({ keep = true } = {}) {
  if (S.mode !== 'design') return;
  if (locked()) resetSim();
  // a new component that was not saved waits as a draft; changes to a library component are dropped unless saved
  if (S.mate) mateCancel();
  if (keep !== false) keepDraft();
  const D = S.design; S.design = null; S.mode = 'line'; S.dof = {};
  undoS.length = 0; redoS.length = 0; undoS.push(...D.undo); redoS.push(...D.redo);
  capUndo(undoS); capUndo(redoS); // kept above 120 while a hold was on (a batch): trimmed now, or when the hold ends
  S.sel = D.sel; S.isDemo = D.isDemo; S.tab = D.tab || 'prop';
  document.body.classList.remove('design', 'asm');
  renderLib();
  loadDoc(D.line);
}
// Start an empty component in the designer.
export function newComponent() { store.set(KEYDRAFT, null); if (S.mode === 'design' && S.design.env !== 'asm') { S.sel = null; undoS.length = 0; redoS.length = 0; loadDoc(emptyComponent()); persist(); } else openDesigner(); }

// The degrees of freedom the mechanism still has (what the library lists for a component): the assembly's
// DOF, not one count per part. A suppressed component is not in the assembly, so its freedom does not count.
export const dofTotal = () => dofSum(S.doc, S.dof || {});
// Save the component to the library (a new entry, or the one being edited), then go back to the line.
export function saveToLibrary() {
  if (S.mode !== 'design') return;
  if (locked()) resetSim(); // save the component as it was assembled, not where the motion test left it
  // the component as it is committed: a mate only previewed in the Mate PropertyManager is not kept
  const d = JSON.parse(S.mate ? S.mate.orig : JSON.stringify(S.doc));
  if (!d.items.length) return toast('Add at least one part before saving the component');
  let name = (d.title || '').trim() || 'Component';
  // a new component whose name another one already has gets a number, so the two can be told apart
  const taken = new Set(libList().filter(c => c.id !== d.lib).map(c => c.name));
  if (taken.has(name)) { let i = 2; while (taken.has(`${name} (${i})`)) i++; name = `${name} (${i})`; }
  const bl = blockedMotions().length, thumb = thumbnail();
  if (d.mount) rebase(d);
  const e = libSave({ id: d.lib || undefined, name, def: d, meta: d.meta, thumb, dof: dofTotal() });
  if (!e) return toast(libError() === 'full' ? 'Could not save the component: this browser\'s storage is full. It is still open here.' : 'Could not save the component');
  store.set(KEYDRAFT, null);
  // the assembly this component came from (Add Motion) is now linked to it: Save to Library there updates it
  const a = store.get(KEYASM);
  if (a && Array.isArray(a.items) && a.items.length && (!a.fromLib || a.fromLib.id === e.id) && a.items.every(i => d.items.some(j => j.id === i.id))) store.set(KEYASM, { ...a, fromLib: { id: e.id, v: e.v } });
  closeDesigner({ keep: false });
  $('#q').value = ''; renderLib();
  toast(`Saved ${e.name} to My Components · drag it into the line${bl ? `. ${bl === 1 ? 'One motion is' : bl + ' motions are'} held by a mate and won't run: edit the component to fix ${bl === 1 ? 'it' : 'them'}` : ''}`);
  return e;
}

// Put a component's mounting face on the floor of its own frame: the face faces down (−Z) with its centre at
// the origin, so the component stands on whatever it is dropped on by that face (as SolidWorks' mate
// references and build123d's named joints let a library part go in by a chosen face). Changes d in place.
export function rebase(d) {
  const F = d.mount && featWorld(world, d.mount.f); if (!F) return false;
  const down = new THREE.Vector3(0, 0, -1), n = F.n.clone().normalize();
  const q = n.dot(down) < -0.999999 ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI) : new THREE.Quaternion().setFromUnitVectors(n, down);
  const p = F.p.clone().applyQuaternion(q).negate();
  const R = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
  if (R.elements.every((v, i) => Math.abs(v - new THREE.Matrix4().elements[i]) < 1e-9)) return false;
  const D = Math.PI / 180, r4 = x => Math.abs(x) < 1e-9 ? 0 : Math.round(x * 1e4) / 1e4;
  for (const it of d.items) {
    if (it.parent) continue;
    const M = new THREE.Matrix4().compose(new THREE.Vector3(...it.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(it.rot[0] * D, it.rot[1] * D, it.rot[2] * D, 'ZYX')), new THREE.Vector3(1, 1, 1));
    const N = R.clone().multiply(M), pos = new THREE.Vector3(), quat = new THREE.Quaternion(); N.decompose(pos, quat, new THREE.Vector3());
    const e = new THREE.Euler().setFromQuaternion(quat, 'ZYX');
    it.pos = pos.toArray().map(r4); it.rot = [e.x, e.y, e.z].map(a => r4(a / D));
  }
  for (const dv of d.drivers || []) {
    dv.ax = new THREE.Vector3(...dv.ax).applyQuaternion(q).toArray().map(r4);
    dv.pt = new THREE.Vector3(...dv.pt).applyMatrix4(R).toArray().map(r4);
  }
  // the reference poses that mates keep in the component's frame turn with it, so a Gear does not jump and a
  // Linear/Linear Coupler keeps its start: an old-style Gear (no rf 2; newer ones are measured in the gear pair's own
  // carrier frame, which turns with the parts) keeps each part's orientation (two quaternions), the Coupler a
  // point and a direction on each side. Rack Pinion, Screw, Hinge and Lock keep poses of one part relative to
  // another, which the turn leaves as they are.
  const r9 = x => Math.round(x * 1e9) / 1e9;
  for (const m of d.mates || []) {
    if (m.t === 'gear' && m.rf !== 2 && Array.isArray(m.ref) && m.ref.length === 8)
      m.ref = [0, 4].flatMap(i => new THREE.Quaternion(...m.ref.slice(i, i + 4)).premultiply(q).toArray()).map(r9);
    if (m.t === 'coupler' && Array.isArray(m.ref) && m.ref.length === 12) {
      const v = i => new THREE.Vector3(...m.ref.slice(i, i + 3));
      m.ref = [...v(0).applyMatrix4(R).toArray(), ...v(3).applyQuaternion(q).toArray(), ...v(6).applyMatrix4(R).toArray(), ...v(9).applyQuaternion(q).toArray()].map(x => Math.round(x * 1e6) / 1e6);
    }
  }
  return true;
}
