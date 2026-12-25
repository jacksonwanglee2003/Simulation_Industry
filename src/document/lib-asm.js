// Assembly ↔ Library, as SolidWorks' Design Library does it for assemblies:
// - Save to Library in the Assembly environment keeps the assembly as a library component in one step
//   (no motion needed), or updates the component the assembly came from (a new version).
// - Open in Assembly opens a library component's parts and mates in the Assembly environment, linked to
//   the entry (fromLib), so it can be changed there and saved back.
// - A library component goes into an assembly as one sub-assembly named after it (rigid, as SolidWorks
//   inserts a component; flexible when it moves: a motion, or mates that leave its parts free, so its
//   mechanism still works and can be dragged), with its
//   own parts and mates, placed beside what is there or where it is dropped. Sub-assemblies are one level
//   deep: the component's own sub-assemblies are flattened into it (a rigid one inside a flexible component
//   stays a rigid sub-assembly of its own beside it, so its parts still move as one body).
// The component's sub-assemblies (doc.subs) go everywhere the assembly goes: the entry, Add Motion,
// Open in Assembly and Update; each inserted copy gets sub-assemblies of its own (new ids).
import * as THREE from 'three';
import { S, redoS, run, undoS } from '../core/state.js';
import { D2R, fixMeta, uid } from '../equipment/catalog.js';
import { slotKeys } from '../mates/geometry.js';
import { modal, toast } from '../ui/dialogs.js';
import { esc } from '../core/util.js';
import { thumbnail } from '../viewport/thumbnail.js';
import { world } from '../viewport/scene.js';
import { committedDoc, inAsm, openAssembly } from './asm.js';
import { makeSub } from './subasm.js';
import { activeMates, nextInst, poseM, subById, subItems, subLabel, subsOf, takeLocks } from '../mates/sub.js';
import { refParts } from '../simulation/mechanism.js';
import { dofTotal } from './designer.js';
import { loadSrc, srcReady, srcsSaved } from './cad-src.js';
import { libAt, libError, libGen, libGet, libList, libMissing, libOnSave, libSave, libSaved, libUseSrcs, missingNote } from './library.js';
import { fixExplode, fixPositions } from './asm-extra.js';
import { MATE } from '../mates/types.js';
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
// still there (and its name, unless a new one is given). Returns the entry, or null.
export function saveAsmToLibrary({ name, cat, update = false } = {}) {
  if (!inAsm()) return null;
  if (locked()) resetSim();
  // the assembly as it is committed: not where a motion test left it, nor a mate or move only previewed
  const d = JSON.parse(JSON.stringify(committedDoc()));
  if (!d.items.length) { toast('Insert parts before saving the assembly to the library'); return null; }
  const prev = update ? asmEntry() : null, ids = new Set(d.items.map(i => i.id));
  // its sub-assemblies come along (rigid ones with the locks that hold them in one piece)
  // and its exploded view and saved positions (said even when there are none, so an Update can take them away)
  const def = { items: d.items, mates: d.mates, drivers: [], ...(subsOf(d).length ? { subs: d.subs } : {}), explode: d.explode || null, positions: d.positions || null };
  let meta = {};
  if (prev) {
    def.drivers = (prev.def.drivers || []).filter(v => ids.has(v.part));
    if (prev.def.mount && ids.has(prev.def.mount.part)) def.mount = prev.def.mount;
    meta = { ...(prev.meta || {}) };
  }
  if (cat != null) meta.cat = String(cat).trim();
  meta = fixMeta(meta);
  const e = libSave({ id: prev ? prev.id : undefined, name: freeName(name || (prev ? prev.name : d.title), prev && prev.id), def, ...(Object.keys(meta).length ? { meta } : {}), thumb: thumbnail(), dof: dofTotal(), mdof: mechDofOf(S.doc, S.dof) });
  if (!e) { if (libError() !== 'full') toast('Could not save the assembly to the library'); return null; }
  // the link holds through Undo and Redo too
  S.doc.fromLib = { id: e.id, v: e.v }; persist();
  for (const st of [undoS, redoS]) for (let i = 0; i < st.length; i++) { const o = JSON.parse(st[i]); o.fromLib = S.doc.fromLib; st[i] = JSON.stringify(o); }
  const kept = def.drivers.length;
  if (!warnUnkept(e)) toast(`${prev ? 'Updated' : 'Saved'} ${e.name} in My Components · version ${e.v}${kept ? ` · kept its ${kept} motion${kept > 1 ? 's' : ''}` : ''} · drag it into the Layout`);
  return e;
}
// A saved entry whose part files this browser could not keep (its storage is full) is in My Components for
// this session only: say so instead of "Saved", now if that is known already, else once the write is done.
// Answers whether it said so now.
export function warnUnkept(e) {
  const say = () => toast(`${e.name} is in My Components for now, but ${missingNote(libMissing(e, true), e)} could not be kept: this browser's storage is full. Export it (right-click › Export Component) or free space under Storage, or it will not build after the page is closed.`);
  if (libMissing(e, true).length) { say(); return true; }
  Promise.all([libSaved(), srcsSaved()]).then(() => { const c = libGet(e.id); if (c && libMissing(c, true).length) say(); });
  return false;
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
// Insert a library component into the open assembly, as SolidWorks inserts one: a sub-assembly named after
// the entry (rigid; flexible when the component moves, see libMoves) holding its parts and mates, new ids, beside the
// assembly (or centred on at.ground). The parts stay where they are to each other; only an empty assembly
// keeps the component's fixed part fixed. The component's own sub-assemblies are flattened into it, except
// that a rigid one inside a flexible component stays a rigid sub-assembly of its own (each copy its own).
// Resolves to the new items ([] if it could not).
export async function insertLibComponent(id, at) {
  if (!inAsm()) return [];
  const c = libGet(id); if (!c) { toast('That component is no longer in the library'); return []; }
  if (!asmReady(c)) { toast(`${c.name} has parts from Part Templates. Open it with Edit and Convert them first.`); return []; }
  if (locked()) resetSim();
  libUseSrcs(c);
  const gen = run.gen;
  await srcReady(); if (!inAsm() || run.gen !== gen) return [];
  const miss = libMissing(c);
  if (miss.length) { toast(`Could not insert ${c.name}: ${missingNote(miss, c)} ${miss.length === 1 ? 'is' : 'are'} not in this browser (they were not kept, as when the storage was full). Import its component or library file again.`); return []; }
  const keys = [...new Set(c.def.items.map(i => i.src))], built = await Promise.all(keys.map(loadSrc)), bodies = new Map(keys.map((k, i) => [k, built[i]]));
  if (built.some(b => !b || !b.length)) { toast(`Could not build the parts of ${c.name}`); return []; }
  if (!inAsm() || run.gen !== gen) return [];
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
    const n = { ...it, id: uid(), lref: { s: '', i: it.id } }; delete n.bb; map.set(it.id, n.id);
    n.pos = it.pos.map((v, k) => v + off[k]); // full precision: the mates hold exactly as saved
    if (!empty) delete n.fixed;
    if (names.has(n.name)) { let k = 2; while (names.has(`${it.name} ${k}`)) k++; n.name = `${it.name} ${k}`; }
    names.add(n.name); return n;
  });
  const mates = src.mates.map(m => { const o = { ...m, id: 'm' + uid().slice(1) }; for (const k of slotKeys(m)) o[k] = { ...m[k], id: map.get(m[k].id) }; return o; });
  pushUndo();
  const made = libSubs(c, src.subs, items);
  // each part remembers its copy and its part in the entry, for Update from Library
  const top0 = made.find(x => x.lib); if (top0) for (const it of items) it.lref.s = top0.id;
  S.doc.items.push(...items); S.doc.mates.push(...mates); S.sel = items[0].id;
  changed();
  const top = made.find(x => x.lib), what = top ? ` as the ${top.flex ? 'flexible' : 'rigid'} sub-assembly ${top.name}` : '';
  toast(`Inserted ${c.name}${what}: ${items.length} part${items.length > 1 ? 's' : ''}${mates.length ? ` and ${mates.length} mate${mates.length > 1 ? 's' : ''}` : ''}${c.def.drivers.length ? ' (its motions stay in the library component)' : ''}${top ? ' · right-click it to make it ' + (top.flex ? 'Rigid' : 'Flexible') + ' or Dissolve it' : ''}`);
  return items;
}
// The sub-assemblies of one inserted copy of a library component (items: the copy's components, with new ids
// and the component's sub ids still on them). The component is one sub-assembly named after the entry,
// rigid unless it moves; its own sub-assemblies are flattened into it, but a rigid one inside a flexible
// component stays a rigid sub-assembly of its own (new id, locks taken again where its parts stand).
// Pushes them on S.doc.subs. Returns them.
// A component that moves goes in flexible, so it keeps working in the assembly: one with a motion, or a
// mechanism (mates between its parts that leave it free degrees of freedom: a slide, a gearbox). One that
// does not move (no mate, or fully defined) goes in rigid, as SolidWorks inserts a sub-assembly.
// The mechanism is counted relative to the component's own base: the freedom its parts have relative to one
// another. A group of parts held together (a Lock mate to the seed of a pattern, a rigid sub-assembly) that
// floats as one body has no mechanism: it goes in rigid.
export function libMoves(c) {
  if (c.def.drivers && c.def.drivers.length) return true;
  const doc = { items: c.def.items, mates: c.def.mates || [], subs: c.def.subs };
  const ms = activeMates(doc).filter(m => !m.virt);
  if (!ms.length) return false;
  if (Number.isInteger(c.mdof)) return c.mdof > 0;
  return c.dof == null || mechDof(doc, c.dof) > 0;
}
// The groups of parts held to no fixed part: each hangs from its first part (refParts), the root.
const rootsOf = (doc, ref = refParts(doc).ref) => (doc.items || []).filter(i => !i.sup && !i.fixed && (i.type === 'cad' || i.type === 'part') && ref.get(i.id) == null);
// The degrees of freedom of an assembly's parts relative to one another (its mechanism), from the DOF the
// solver gives each part (S.dof: a part's DOF relative to the part it hangs from): a root moves in all 6 ways
// as its whole group does, which is the group floating, not a mechanism, so roots do not count.
export function mechDofOf(doc, dof) {
  const { ref } = refParts(doc), roots = new Set(rootsOf(doc, ref).map(i => i.id));
  return (doc.items || []).filter(i => !i.sup && !roots.has(i.id)).reduce((a, i) => a + ((dof && dof[i.id] && dof[i.id].n) || 0), 0);
}
// The same from an entry's DOF total (an entry saved before mdof was kept): the 6 of each root taken off.
// A total smaller than that is already counted without them.
export function mechDof(doc, dof) {
  const n = rootsOf(doc).length * 6, d = +dof || 0;
  return d < n ? d : d - n;
}
// Saves of the component open in the designer (Library environment, Add Motion) count its mechanism too.
libOnSave(e => {
  if (S.mode !== 'design' || !S.doc || !Array.isArray(S.doc.items)) return null;
  const ids = new Set(S.doc.items.map(i => i.id));
  if (ids.size !== e.def.items.length || !e.def.items.every(i => ids.has(i.id))) return null;
  return mechDofOf(S.doc, S.dof);
});
function libSubs(c, subs, items) {
  const flex = libMoves(c), inner = new Map((Array.isArray(subs) ? subs : []).map(s => [s.id, s])), out = [];
  const keep = flex ? [...inner.values()].filter(s => !s.flex && items.filter(i => i.sub === s.id).length > 1) : [];
  for (const s of keep) {
    const its = items.filter(i => i.sub === s.id);
    for (const it of its) delete it.sub;
    out.push(makeSub(S.doc, its, { name: `${c.name} / ${s.name}`, ...(s.file ? { file: s.file } : {}) }));
  }
  const rest = items.filter(i => !out.some(s => s.id === i.sub));
  for (const it of rest) delete it.sub;
  if (rest.length > 1) {
    const s = makeSub(S.doc, rest, { name: c.name, flex });
    // the library entry it came from (and its version), for Update from Library
    s.lib = { id: c.id, v: c.v || 1 };
    out.push(s);
  }
  return out;
}

// ---- Update from Library / Replace with Library Component
// A library component inserted into an assembly is one sub-assembly that remembers its entry and version
// (sub.lib). When the entry has a newer version, Update from Library puts the new version's parts and mates in
// its place, as SolidWorks reloads a sub-assembly whose file changed: the sub-assembly keeps its place (the
// entry's frame stays where its anchor puts it), its name, Rigid/Flexible and the parts that are still in the
// entry (same ids, names, fixed, hidden, suppressed), so mates from the rest of the assembly to them hold
// where the face, edge or vertex they use is still on the part. Mates that cannot be kept are deleted and
// listed. Replace with Library Component does the same with another entry (parts matched by name).

// The entry a sub-assembly could be updated to: its library entry when that has a newer version, else null.
// (The tree asks on every redraw, so the entries are read once per change of the library.)
let seen = { g: -1, m: null };
export function libUpdateOf(s) {
  if (!s || !s.lib) return null;
  if (seen.g !== libGen()) seen = { g: libGen(), m: new Map(libList().map(c => [c.id, c])) };
  const c = seen.m.get(s.lib.id); if (!c || !asmReady(c)) return null;
  return (c.v || 1) > (+s.lib.v || 1) ? c : null;
}
// The components of one inserted copy: the sub-assembly's own, and those of the rigid sub-assemblies its
// insert kept beside it (all their parts carry the copy's id).
function copyOf(doc, s) {
  const extra = subsOf(doc).filter(x => x.id !== s.id && subItems(doc, x.id).length && subItems(doc, x.id).every(i => i.lref && i.lref.s === s.id));
  const ids = new Set([s.id, ...extra.map(x => x.id)]);
  return { items: doc.items.filter(i => ids.has(i.sub)), extra };
}
const bare = n => String(n || '').replace(/\s+\d+$/, '');
const D2Rx = Math.PI / 180;
function poseFrom(M) {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, new THREE.Vector3());
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), r = x => Math.abs(x) < 1e-10 ? 0 : x;
  return { pos: [p.x, p.y, p.z].map(r), rot: [e.x, e.y, e.z].map(a => r(a / D2Rx)) };
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const offAxis = (p, o, n) => { const d = sub3(p, o), t = dot3(d, n); return Math.hypot(d[0] - n[0] * t, d[1] - n[1] * t, d[2] - n[2] * t); };
// Is feature f (on a part, in its own coordinates) still on body b (its mesh's faces and edges tables)?
// Answers the feature (its face or edge index updated), or null.
function featOn(f, b) {
  if (!f || f.auto || !f.p) return f;
  if (!b) return null;
  const E = 1e-3, par = (a, c) => Math.abs(dot3(a, c)) > 1 - 1e-6;
  if (f.k === 'point') {
    for (const e of b.edges || []) for (const q of [e.a, e.b, e.c].filter(Boolean)) if (Math.hypot(...sub3(q, f.p)) < E) return f;
    return null;
  }
  if (f.edge != null) {
    const i = (b.edges || []).findIndex(e => f.ek === 'circle' ? e.k === 'circle' && Math.hypot(...sub3(e.c, f.p)) < E && par(e.n, f.n) && (!f.r || Math.abs(e.r - f.r) < E)
      : e.k === 'line' && (() => { const d = sub3(e.b, e.a), l = Math.hypot(...d); return l > 1e-9 && par(d.map(x => x / l), f.n) && offAxis(f.p, e.a, d.map(x => x / l)) < E; })());
    return i < 0 ? null : { ...f, edge: i };
  }
  const i = (b.faces || []).findIndex(fc => fc.k === f.k && (f.k === 'plane' ? dot3(fc.n, f.n) > 1 - 1e-6 && Math.abs(dot3(sub3(f.p, fc.p), fc.n)) < E
    : par(fc.n, f.n) && offAxis(f.p, fc.p, fc.n) < E && (!f.r || !fc.r || Math.abs(fc.r - f.r) < E)));
  return i < 0 ? null : { ...f, ...(f.fi != null ? { fi: i } : {}) };
}
const mateName = (doc, m) => `${(MATE[m.t] && MATE[m.t].l) || 'Mate'} (${[...new Set(slotKeys(m).map(k => m[k] && (doc.items.find(i => i.id === m[k].id) || {}).name).filter(Boolean))].join(' – ')})`;

// Put entry c (the version it has now) in the place of sub-assembly sid's components. replace: c is another
// entry (Replace with Library Component), its parts matched to the copy's by name. Resolves to a report
// { kept, added, removed, lost: [mate names] }, or null if nothing was done.
export async function updateSubFromLib(sid, { entry, replace = false } = {}) {
  if (!inAsm()) return null;
  const s0 = subById(S.doc, sid); if (!s0) return null;
  const c = libGet(entry || (s0.lib && s0.lib.id));
  if (!c) { toast(replace ? 'That component is no longer in the library' : `${subLabel(S.doc, s0)} came from a library component that is no longer in the library`); return null; }
  if (!asmReady(c)) { toast(`${c.name} has parts from Part Templates. Open it with Edit and Convert them first.`); return null; }
  if (locked()) resetSim();
  libUseSrcs(c);
  await srcReady(); if (!inAsm()) return null;
  const miss = libMissing(c);
  if (miss.length) { toast(`Could not ${replace ? 'replace with' : 'update from'} ${c.name}: ${missingNote(miss, c)} ${miss.length === 1 ? 'is' : 'are'} not in this browser. Import its component or library file again.`); return null; }
  const keys = [...new Set(c.def.items.map(i => i.src))], built = await Promise.all(keys.map(loadSrc)), bodies = new Map(keys.map((k, i) => [k, built[i]]));
  if (built.some(b => !b || !b.length)) { toast(`Could not build the parts of ${c.name}`); return null; }
  if (!inAsm()) return null;
  const s = subById(S.doc, sid); if (!s) return null;
  const doc = S.doc, { items: olds, extra } = copyOf(doc, s); if (!olds.length) return null;
  // the entry as this copy was inserted from (its version), for where its parts were in the entry
  const was = s.lib ? libAt(s.lib.id, s.lib.v) : null, wasById = new Map(((was && was.def.items) || []).map(i => [i.id, i]));
  const nd = JSON.parse(JSON.stringify(c.def)), nById = new Map(nd.items.map(i => [i.id, i]));
  // each new part's counterpart in the copy: the same part of the entry (lref), else the same name
  const match = new Map(), used = new Set(), nameOf = it => { const w = it.lref && wasById.get(it.lref.i); return w ? w.name : it.name; };
  if (!replace) for (const it of olds) { const ni = it.lref && nById.get(it.lref.i); if (ni && !match.has(ni.id)) { match.set(ni.id, it); used.add(it.id); } }
  for (const pass of [x => x, bare]) for (const ni of nd.items) {
    if (match.has(ni.id)) continue;
    const it = olds.find(o => !used.has(o.id) && pass(nameOf(o)) === pass(ni.name)); if (it) { match.set(ni.id, it); used.add(it.id); }
  }
  // where the entry's frame is in the assembly: the copy's anchor (or another part) where it stands now,
  // against where that part is in the entry it came from (the new version's place for it if that is not kept)
  const anc = [olds.find(i => i.id === s.anchor), ...olds].filter(Boolean);
  let T = null;
  for (const it of anc) {
    const w = (it.lref && wasById.get(it.lref.i)) || (!replace && it.lref && nById.get(it.lref.i)); if (!w) continue;
    T = poseM(it).multiply(poseM(w).invert()); break;
  }
  if (!T) { const a = anc[0], m0 = nd.items.find(ni => match.get(ni.id) === a) || nd.items[0]; T = poseM(a).multiply(poseM(m0).invert()); }
  pushUndo();
  const label0 = subLabel(doc, s);
  const names = new Set(doc.items.filter(i => !olds.includes(i)).map(i => i.name)), idMap = new Map(), made = [];
  for (const ni of nd.items) {
    const o = match.get(ni.id), n = { ...ni, ...poseFrom(T.clone().multiply(poseM(ni))), lref: { s: s.id, i: ni.id } };
    delete n.fixed; delete n.sub; delete n.hidden; delete n.sup;
    if (o) { n.id = o.id; n.name = o.name; for (const k of ['fixed', 'hidden', 'sup', 'csys']) if (o[k]) n[k] = o[k]; }
    else {
      n.id = uid();
      if (names.has(n.name)) { let k = 2; while (names.has(`${ni.name} ${k}`)) k++; n.name = `${ni.name} ${k}`; }
    }
    names.add(n.name); n.sub = s.id; idMap.set(ni.id, n.id); made.push(n);
  }
  const keptIds = new Set(made.map(i => i.id)), oldIds = new Set(olds.map(i => i.id)), oldBy = new Map(olds.map(i => [i.id, i])), newBy = new Map(made.map(i => [i.id, i]));
  // mates: those inside the copy are the new version's; those to the rest of the assembly stay where their
  // part and feature still are
  const mates = [], lost = []; let ext = 0;
  for (const m of doc.mates) {
    const ks = slotKeys(m).filter(k => m[k]), inn = ks.filter(k => oldIds.has(m[k].id));
    if (!inn.length) { mates.push(m); continue; }
    if (inn.length === ks.length) continue;
    const o = { ...m }; let good = true;
    for (const k of inn) {
      const a = oldBy.get(m[k].id), b = newBy.get(m[k].id);
      if (!b) { good = false; break; }
      if (a.src === b.src && (a.body || 0) === (b.body || 0)) continue;
      const bd = (bodies.get(b.src) || [])[b.body || 0], f = featOn(m[k], bd && (bd.mesh || bd)); if (!f) { good = false; break; }
      o[k] = f;
    }
    if (good) { mates.push(o); ext++; } else lost.push(mateName(doc, m));
  }
  for (const m of nd.mates) { const o = { ...m, id: 'm' + uid().slice(1) }; for (const k of slotKeys(m)) if (m[k]) o[k] = { ...m[k], id: idMap.get(m[k].id) }; mates.push(o); }
  // the parts go where the copy's were (its anchor first), the copy's other sub-assemblies away
  const at = doc.items.findIndex(i => oldIds.has(i.id));
  doc.items = doc.items.filter(i => !oldIds.has(i.id)); doc.items.splice(Math.max(0, Math.min(at, doc.items.length)), 0, ...made);
  doc.mates = mates;
  if (extra.length) doc.subs = subsOf(doc).filter(x => !extra.includes(x));
  // the new version's own rigid sub-assemblies inside a flexible copy stay one body each, as on insert
  const inner = new Map((Array.isArray(nd.subs) ? nd.subs : []).map(x => [x.id, x]));
  if (s.flex) for (const x of inner.values()) {
    const its = made.filter(i => nById.get(i.lref.i) && nById.get(i.lref.i).sub === x.id);
    if (!x.flex && its.length > 1) makeSub(doc, its, { name: `${c.name} / ${x.name}`, ...(x.file ? { file: x.file } : {}) });
  }
  // replaced: the sub-assembly is the other component now, named after it (with its next instance number)
  if (replace && s.name !== c.name) { s.name = c.name; s.inst = nextInst({ subs: subsOf(doc).filter(x => x !== s) }, c.name); }
  s.lib = { id: c.id, v: c.v || 1 };
  if (!s.flex) takeLocks(doc, s);
  // the assembly's exploded view and positions lose the parts that are gone
  const ex = fixExplode(doc.explode, doc.items), pos = fixPositions(doc.positions, doc.items);
  if (ex) doc.explode = ex; else delete doc.explode;
  if (pos.length) doc.positions = pos; else delete doc.positions;
  if (S.sel && oldIds.has(S.sel) && !keptIds.has(S.sel)) S.sel = made[0].id;
  changed();
  const r = { ext, kept: made.filter(i => oldIds.has(i.id)).length, added: made.filter(i => !oldIds.has(i.id)).length, removed: olds.filter(i => !keptIds.has(i.id)).length, lost };
  const what = `${replace ? 'Replaced' : 'Updated'} ${label0} ${replace ? `with ${c.name}` : `to version ${c.v || 1}`}: ${[r.kept ? `${r.kept} part${r.kept === 1 ? '' : 's'} kept` : '', r.added ? `${r.added} added` : '', r.removed ? `${r.removed} removed` : ''].filter(Boolean).join(', ')}`;
  if (lost.length) modal(replace ? 'Replace with Library Component' : 'Update from Library', `<p>${esc(what)}.</p><p>${lost.length === 1 ? 'One mate' : `${lost.length} mates`} to the rest of the assembly could not be kept, because the part or the face, edge or vertex ${lost.length === 1 ? 'it uses is' : 'they use are'} not in ${esc(c.name)} any more. ${lost.length === 1 ? 'It was' : 'They were'} deleted:</p><ul class="lconf">${lost.map(n => `<li>${esc(n)}</li>`).join('')}</ul><p>Undo puts the sub-assembly back as it was.</p>`);
  else toast(`${what}${ext ? ` · its ${ext} mate${ext === 1 ? '' : 's'} to the assembly kept` : ''}`);
  return r;
}
