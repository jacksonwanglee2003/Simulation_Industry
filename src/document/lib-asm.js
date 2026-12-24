// Assembly ↔ Library, as SolidWorks' Design Library does it for assemblies:
// - Save to Library in the Assembly environment keeps the assembly as a library component in one step
//   (no motion needed), or updates the component the assembly came from (a new version).
// - Open in Assembly opens a library component's parts and mates in the Assembly environment, linked to
//   the entry (fromLib), so it can be changed there and saved back.
// - A library component goes into an assembly as its parts with their mates (flattened, as SolidWorks'
//   Dissolve Subassembly leaves them), placed beside what is there or where it is dropped.
import * as THREE from 'three';
import { S, redoS, run, undoS } from '../core/state.js';
import { D2R, fixMeta, uid } from '../equipment/catalog.js';
import { slotKeys } from '../mates/geometry.js';
import { toast } from '../ui/dialogs.js';
import { thumbnail } from '../viewport/thumbnail.js';
import { world } from '../viewport/scene.js';
import { inAsm, openAssembly } from './asm.js';
import { dofTotal } from './designer.js';
import { loadSrc } from './cad-src.js';
import { libError, libGet, libList, libSave, libUseSrcs } from './library.js';
import { changed, persist, pushUndo } from './lifecycle.js';
import { resetSim } from './playback.js';
import { locked } from './query.js';

// A name no other entry has (an entry keeps its own name when it is updated).
export function freeName(name, keepId) {
  const taken = new Set(libList().filter(c => c.id !== keepId).map(c => c.name));
  let n = String(name || '').trim() || 'Assembly'; if (!taken.has(n)) return n;
  let i = 2; while (taken.has(`${n} (${i})`)) i++; return `${n} (${i})`;
}
// The library entry the open assembly came from (and still exists), or null.
export const asmEntry = () => inAsm() && S.doc.fromLib ? libGet(S.doc.fromLib.id) : null;
// Library components made only of B-rep parts (from the Part environment or STEP files) can go into an assembly.
export const asmReady = c => !!c && c.def.items.length > 0 && c.def.items.every(i => i.type === 'cad');

// Save the open assembly to the library: a new static component, or (update) a new version of the
// entry it came from, which keeps that entry's motions, mounting face and properties where its parts are
// still there. Returns the entry, or null.
export function saveAsmToLibrary({ name, cat, update = false } = {}) {
  if (!inAsm()) return null;
  if (locked()) resetSim();
  // the assembly as it is committed: not where a motion test left it, nor a mate or move only previewed
  const d = JSON.parse(run.snap0 || (S.mate && S.mate.orig) || JSON.stringify(S.doc));
  if (!d.items.length) { toast('Insert parts before saving the assembly to the library'); return null; }
  const prev = update ? asmEntry() : null, ids = new Set(d.items.map(i => i.id));
  const def = { items: d.items, mates: d.mates, drivers: [] };
  let meta = {};
  if (prev) {
    def.drivers = (prev.def.drivers || []).filter(v => ids.has(v.part));
    if (prev.def.mount && ids.has(prev.def.mount.part)) def.mount = prev.def.mount;
    meta = { ...(prev.meta || {}) };
  }
  if (cat != null) meta.cat = String(cat).trim();
  meta = fixMeta(meta);
  const e = libSave({ id: prev ? prev.id : undefined, name: freeName(name || d.title, prev && prev.id), def, ...(Object.keys(meta).length ? { meta } : {}), thumb: thumbnail(), dof: dofTotal() });
  if (!e) { if (libError() !== 'full') toast('Could not save the assembly to the library'); return null; }
  // the link holds through Undo and Redo too
  S.doc.fromLib = { id: e.id, v: e.v }; persist();
  for (const st of [undoS, redoS]) for (let i = 0; i < st.length; i++) { const o = JSON.parse(st[i]); o.fromLib = S.doc.fromLib; st[i] = JSON.stringify(o); }
  const kept = def.drivers.length;
  toast(`${prev ? 'Updated' : 'Saved'} ${e.name} in My Components · version ${e.v}${kept ? ` · kept its ${kept} motion${kept > 1 ? 's' : ''}` : ''} · drag it into the Layout`);
  return e;
}

// Open a library component in the Assembly environment (it replaces the assembly open there).
export function openEntryInAssembly(id) {
  const c = libGet(id); if (!c) { toast('That component is no longer in the library'); return false; }
  if (!asmReady(c)) { toast(`${c.name} has parts from Part Templates. Open it with Edit and Convert them first.`); return false; }
  libUseSrcs(c);
  openAssembly({ doc: { ...JSON.parse(JSON.stringify(c.def)), title: c.name, fromLib: { id: c.id, v: c.v || 1 } } });
  toast(`${c.name} is open in the Assembly · Save to Library updates it`);
  return true;
}

// The box around some items' bodies (built first), in the assembly's frame.
function boxOf(items) {
  const b = new THREE.Box3(), m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (const it of items) {
    const bb = it.bb || [[0, 0, 0], [0, 0, 0]];
    q.setFromEuler(new THREE.Euler(it.rot[0] * D2R, it.rot[1] * D2R, it.rot[2] * D2R, 'ZYX'));
    m.compose(new THREE.Vector3(...it.pos), q, new THREE.Vector3(1, 1, 1));
    b.union(new THREE.Box3(new THREE.Vector3(...bb[0]), new THREE.Vector3(...bb[1])).applyMatrix4(m));
  }
  return b;
}
// Insert a library component into the open assembly: its parts and mates, new ids, beside the assembly
// (or centred on at.ground). The parts stay where they are to each other; only an empty assembly keeps the
// component's fixed part fixed. Resolves to the new items ([] if it could not).
export async function insertLibComponent(id, at) {
  if (!inAsm()) return [];
  const c = libGet(id); if (!c) { toast('That component is no longer in the library'); return []; }
  if (!asmReady(c)) { toast(`${c.name} has parts from Part Templates. Open it with Edit and Convert them first.`); return []; }
  if (locked()) resetSim();
  libUseSrcs(c);
  const keys = [...new Set(c.def.items.map(i => i.src))], built = await Promise.all(keys.map(loadSrc)), bodies = new Map(keys.map((k, i) => [k, built[i]]));
  if (built.some(b => !b || !b.length)) { toast(`Could not build the parts of ${c.name}`); return []; }
  const src = JSON.parse(JSON.stringify(c.def)), empty = !S.doc.items.length;
  for (const it of src.items) { const b = bodies.get(it.src)[it.body || 0]; it.bb = b && b.bbox; }
  const gb = boxOf(src.items);
  let off = [0, 0, 0];
  if (at && at.ground) { const ctr = gb.getCenter(new THREE.Vector3()); off = [at.ground.x - ctr.x, at.ground.y - ctr.y, -gb.min.z]; }
  else if (!empty) {
    const all = new THREE.Box3(); for (const it of S.doc.items) { const r = world.rt.get(it.id); if (r) all.expandByObject(r.g); }
    if (!all.isEmpty()) off = [all.max.x + 40 - gb.min.x, all.min.y - gb.min.y, Math.max(0, all.min.z) - gb.min.z];
  }
  const map = new Map(), names = new Set(S.doc.items.map(i => i.name));
  const items = src.items.map(it => {
    const n = { ...it, id: uid() }; delete n.bb; map.set(it.id, n.id);
    n.pos = it.pos.map((v, k) => v + off[k]); // full precision: the mates hold exactly as saved
    if (!empty) delete n.fixed;
    if (names.has(n.name)) { let k = 2; while (names.has(`${it.name} ${k}`)) k++; n.name = `${it.name} ${k}`; }
    names.add(n.name); return n;
  });
  const mates = src.mates.map(m => { const o = { ...m, id: 'm' + uid().slice(1) }; for (const k of slotKeys(m)) o[k] = { ...m[k], id: map.get(m[k].id) }; return o; });
  pushUndo();
  S.doc.items.push(...items); S.doc.mates.push(...mates); S.sel = items[0].id;
  changed();
  toast(`Inserted ${c.name}: ${items.length} part${items.length > 1 ? 's' : ''}${mates.length ? ` and ${mates.length} mate${mates.length > 1 ? 's' : ''}` : ''}${c.def.drivers.length ? ' (its motions stay in the library component)' : ''}`);
  return items;
}
