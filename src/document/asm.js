// Assembly environment: parts made in the Part environment (or read from .part.json and STEP files) are
// inserted as components, the first one fixed, and positioned with SolidWorks-style mates on their real
// faces and axes. It shares the Component Designer's workspace (mates, DOF, undo) without motion.
// The assembly is saved as .asm.json: its components, mates and the part files they refer to (each part
// is carried in the file too, so it opens on its own), and exported as one STEP assembly.
import { cad } from '../cad/client.js';
import * as THREE from 'three';
import { bodiesOf, errorOf, instOf } from '../cad/registry.js';
import { S, redoS, run, undoS } from '../core/state.js';
import { KEYASM, KEYPART, store } from '../core/storage.js';
import { fixDef, newItem, uid } from '../equipment/catalog.js';
import { slotKeys } from '../mates/geometry.js';
import { remapSubs, subById, subLabel, subsOf } from '../mates/sub.js';
import { makeSub } from './subasm.js';
import { fixExplode, fixPositions } from './asm-extra.js';
import { download, toast } from '../ui/dialogs.js';
import { mateCancel, matePreview } from '../ui/mate-manager.js';
import { world } from '../viewport/scene.js';
import { addSrc, addSrcs, getSrc, loadSrc, saveSrcs, srcsOf } from './cad-src.js';
import { enterDesign } from './designer.js';
import { changed, loadDoc, persist, pushUndo } from './lifecycle.js';
import { fixPart } from './part.js';
import { resetSim } from './playback.js';
import { locked } from './query.js';

export const emptyAssembly = (title = 'Assembly1') => ({ app: 'vsim3d', kind: 'assembly', v: 1, title, items: [], mates: [], drivers: [] });
export const inAsm = () => S.mode === 'design' && !!S.design && S.design.env === 'asm';
const fileName = (n, ext) => (String(n || 'Assembly').trim().replace(/[\\/:*?"<>|]+/g, '-') || 'Assembly') + ext;
const baseName = f => String(f || '').replace(/\.(part\.json|asm\.json|json|step|stp)$/i, '');

// An assembly document from a file or a draft: its components, mates and title.
function asmDoc(o, title) {
  const d = fixDef(o);
  // fromLib: the library component it was opened from (Save to Library offers to update it)
  const lib = o && o.fromLib && typeof o.fromLib === 'object' && o.fromLib.id ? { fromLib: { id: String(o.fromLib.id), v: +o.fromLib.v || 1 } } : {};
  const items = d.items.filter(i => i.type === 'cad'), subs = (d.subs || []).filter(s => items.some(i => i.sub === s.id));
  const ex = fixExplode(o && o.explode, items), pos = fixPositions(o && o.positions, items);
  return { ...emptyAssembly(String(o && o.title || title || 'Assembly1')), items, mates: d.mates, ...(subs.length ? { subs } : {}), ...(ex ? { explode: ex } : {}), ...(pos.length ? { positions: pos } : {}), ...lib };
}

// Open the Assembly environment on a document, or on the last draft.
export function openAssembly({ doc } = {}) {
  if (locked()) resetSim();
  if (S.mate) mateCancel();
  const d = doc || store.get(KEYASM);
  const a = d && Array.isArray(d.items) ? asmDoc(d) : emptyAssembly();
  enterDesign('asm');
  loadDoc(a); persist();
  toast(a.items.length ? `Assembly ${a.title} · Insert Components adds more parts` : 'Assembly · Insert Components adds a part from the Part environment or a file');
}
export function newAssembly() {
  store.set(KEYASM, null);
  if (!inAsm()) return openAssembly();
  if (locked()) resetSim();
  if (S.mate) mateCancel();
  S.sel = null; undoS.length = 0; redoS.length = 0;
  loadDoc(emptyAssembly()); persist();
  toast('Started a new assembly');
}

// A component's pose from a 3x4 row-major placement: position (mm) and ZYX Euler angles (degrees).
function poseOf(m) {
  const M = new THREE.Matrix4().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, new THREE.Vector3());
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), r = (x, k) => { const v = Math.round(x * k) / k; return Math.abs(v) < 1e-9 ? 0 : v; };
  return { pos: [p.x, p.y, p.z].map(x => r(x, 1e4)), rot: [e.x, e.y, e.z].map(a => r(a * 180 / Math.PI, 1e6)) };
}
const hex = c => Array.isArray(c) && c.length >= 3 ? '#' + c.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, +x || 0)) * 255).toString(16).padStart(2, '0')).join('') : null;
// World box of a component that is not built yet: its body's box at the item's pose.
function itemBox(it) {
  const b = (bodiesOf(it.src) || [])[it.body || 0], out = new THREE.Box3();
  const bb = b && b.bbox; if (!bb) return out.setFromCenterAndSize(new THREE.Vector3(...it.pos), new THREE.Vector3(40, 40, 40));
  const M = new THREE.Matrix4().compose(new THREE.Vector3(...it.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...it.rot.map(a => a * Math.PI / 180), 'ZYX')), new THREE.Vector3(1, 1, 1));
  return out.set(new THREE.Vector3(...bb[0]), new THREE.Vector3(...bb[1])).applyMatrix4(M);
}
// Where new components go: a group keeps the placement its file gave it and the group as a whole sits
// beside what is already in the assembly (so nothing piles up at the origin), or around the point it was
// dropped at. Moves the items in place.
function placeGroup(items, at) {
  const box = new THREE.Box3(); for (const it of items) box.union(itemBox(it));
  if (box.isEmpty()) return;
  const all = new THREE.Box3();
  for (const it of S.doc.items) { const r = world.rt.get(it.id); if (r) for (const o of r.own) all.expandByObject(o); }
  let d;
  if (at) { const c = box.getCenter(new THREE.Vector3()); d = [at.x - c.x, at.y - c.y, (all.isEmpty() ? 0 : all.min.z) - box.min.z]; }
  else if (all.isEmpty()) return;
  else { const gap = Math.max(40, Math.round(Math.max(box.max.x - box.min.x, all.max.x - all.min.x) * 0.1)); d = [all.max.x + gap - box.min.x, all.min.y - box.min.y, Math.max(0, all.min.z) - box.min.z]; }
  for (const it of items) it.pos = it.pos.map((v, k) => Math.round((v + d[k]) * 1e4) / 1e4);
}
// Add components in one step (one undo step, one solve): unique names, the first component of an empty
// assembly fixed, placed as placeGroup says, the first one selected. sub: { name, file } makes them one
// rigid sub-assembly when the assembly already has components (SolidWorks inserts an assembly as a
// sub-assembly; opened on its own, its parts are the assembly's components).
function addItems(items, { at, keep, sub, groups } = {}) {
  const empty = !S.doc.items.length, names = new Set(S.doc.items.map(i => i.name));
  for (const it of items) {
    const base = it.name || 'Part'; let n = 2; it.name = base;
    while (names.has(it.name)) it.name = `${base} ${n++}`;
    names.add(it.name);
    if (!keep) delete it.fixed;
  }
  if (empty && items.length && !items.some(i => i.fixed)) items[0].fixed = 1;
  if (!empty) placeGroup(items, at);
  pushUndo();
  if (sub && !empty && items.length > 1) { for (const it of items) delete it.sub; makeSub(S.doc, items, sub); }
  else if (groups) for (const g of groups) if (g.items.length) makeSub(S.doc, g.items, g);
  S.doc.items.push(...items); S.sel = items[0] ? items[0].id : S.sel; changed();
}

// Insert every body of a part source as a component (in the Assembly or the Library environment).
// A STEP assembly keeps the placement, name and color the file gives each part; the group sits beside the
// assembly already there (or around opt.at, a point the file was dropped on). Resolves to the new items ([] if it failed).
export async function insertSrc(src, opt = {}) {
  if (S.mode !== 'design') return [];
  if (locked()) resetSim();
  const gen = run.gen;
  const label = src.file || src.name || 'the part', big = src.kind === 'step' && String(src.text || '').length > 3e6;
  if (src.kind === 'step') toast(`Reading ${label}…${big ? ' It is a large file, this can take a while.' : ''}`);
  const key = addSrc(src), bodies = await loadSrc(key);
  if (!bodies || !bodies.length) { toast(`Could not read ${label}: ${errorOf(key) || 'no solid body'}`); return []; }
  // the user opened another document (or left the environment) while the file was read: nothing lands there
  if (S.mode !== 'design' || run.gen !== gen) return [];
  const inst = instOf(key);
  const items = (inst || bodies.map((b, i) => ({ body: i, name: bodies.length === 1 && src.name ? src.name : b.name, m: null, color: b.color }))).map(x => {
    const it = newItem('cad', { name: x.name || src.name || 'Part', src: key, body: x.body, color: hex(x.color || (bodies[x.body] || {}).color) || undefined });
    if (x.m) Object.assign(it, poseOf(x.m));
    return it;
  });
  // opt.name: the name asked for what comes in (the API's insert): the one component, or the sub-assembly of several
  if (opt.name && items.length === 1) items[0].name = opt.name;
  // opened into an empty assembly, the sub-assemblies at the top level of the file stay sub-assemblies (rigid);
  // inserted into an assembly with components, the whole file is one rigid sub-assembly
  const groups = [];
  if (inst && !S.doc.items.length) inst.forEach((x, i) => { if (x.grp == null) return; let g = groups.find(e => e.grp === x.grp); if (!g) groups.push(g = { grp: x.grp, name: x.gname || 'Sub-assembly', file: src.file, items: [] }); g.items.push(items[i]); });
  addItems(items, { at: opt.at, sub: inst && items.length > 1 ? { name: opt.name || src.name || baseName(label), file: src.file } : null, groups });
  saveSrcs();
  if (opt.quiet) return items;
  const fx = items.find(i => i.fixed), sb = !groups.length && items[0] && items[0].sub && subById(S.doc, items[0].sub);
  if (groups.length) toast(`Opened ${label}: ${items.length} components, ${groups.length} rigid sub-assembl${groups.length > 1 ? 'ies' : 'y'} (${groups.map(g => subLabel(S.doc, subById(S.doc, g.items[0].sub))).join(', ')}) as the file nests them${fx ? `. ${fx.name} is fixed` : ''}`);
  else if (sb) toast(`Inserted ${label} as the rigid sub-assembly ${subLabel(S.doc, sb)} (${items.length} components): it moves as one body. Right-click it to make it Flexible or Dissolve it.`);
  else if (items.length > 1) toast(`Inserted ${items.length} components from ${label}${inst ? ', placed as the file places them' : ''}${fx ? `. ${fx.name} is fixed` : ''} · use Mate to assemble them`);
  else toast(fx ? `Added ${items[0].name}. The first part is fixed, like the first part of a SolidWorks assembly.` : `Added ${items[0].name} · use Mate to assemble it`);
  return items;
}
// An assembly file inserted into the open assembly, as SolidWorks inserts a sub-assembly: its components and
// mates come in (flattened, with new ids), floating, beside what is there. Resolves to the new items.
export async function insertAsm(o, name, opt = {}) {
  if (S.mode !== 'design') return [];
  if (locked()) resetSim();
  addSrcs(o.parts);
  const d = asmDoc(o), ids = new Map(), gen = run.gen;
  if (!d.items.length) { toast(`${name || 'That assembly'} has no parts`); return []; }
  await Promise.all([...new Set(d.items.map(i => i.src))].map(k => getSrc(k) ? loadSrc(k) : null));
  if (S.mode !== 'design' || run.gen !== gen) return [];
  const items = d.items.map(i => { const it = { ...JSON.parse(JSON.stringify(i)), id: uid(), parent: null }; ids.set(i.id, it.id); return it; });
  const mates = d.mates.map(m => { const c = JSON.parse(JSON.stringify(m)); c.id = 'm' + uid().slice(1); for (const k of slotKeys(c)) c[k].id = ids.get(c[k].id); return c; });
  const empty = !S.doc.items.length;
  // into an empty assembly the file's own sub-assemblies come too (new ids); into one with components the
  // whole file is one rigid sub-assembly (sub-assemblies inside it are flattened into it)
  const subs = empty ? remapSubs(S.doc, d.subs, ids, items) : [];
  if (!empty) for (const it of items) delete it.sub;
  addItems(items, { at: opt.at, keep: empty, sub: { name: name || d.title, file: opt.file } });
  if (subs.length) S.doc.subs = subsOf(S.doc).concat(subs);
  S.doc.mates.push(...mates); changed(false);
  const miss = items.filter(i => !getSrc(i.src)).length, sb = !empty && items[0] && items[0].sub && subById(S.doc, items[0].sub);
  toast(`Inserted ${items.length} components and ${mates.length} mates from ${name || d.title}${sb ? ` as the rigid sub-assembly ${subLabel(S.doc, sb)} (right-click it to make it Flexible or Dissolve it)` : empty ? '' : ', floating beside the assembly'}${miss ? ` · ${miss} without a part file` : ''}`);
  return items;
}
// The part open in the Part environment (kept in this browser), or null if it has no solid yet.
export function currentPart() {
  const p = S.part || fixPart(store.get(KEYPART));
  return p && p.feats.some(f => f.t !== 'sketch') ? p : null;
}
export function insertCurrentPart(opt = {}) {
  const p = currentPart();
  if (!p) { toast('The Part environment has no solid part yet. Model one there first.'); return Promise.resolve([]); }
  return insertSrc({ kind: 'part', name: p.name, file: fileName(p.name, '.part.json'), feats: p.feats }, opt);
}
// Another copy of a part already in the assembly.
export function insertAgain(key, opt = {}) {
  const s = getSrc(key);
  return s ? insertSrc(s, opt) : Promise.resolve([]);
}
// Insert a part file: .part.json (a part saved from the Part environment) or .step/.stp.
export function insertFile(name, text, opt = {}) {
  if (/\.(step|stp)$/i.test(name)) return insertSrc({ kind: 'step', xcaf: 1, name: baseName(name), file: name, text }, opt);
  let o = null, err = ''; try { o = JSON.parse(text); } catch (e) { o = null; err = String(text || '').trim() ? `it is not a valid file (${e && e.message || e})` : 'the file is empty'; }
  if (o && o.kind === 'assembly') return insertAsm(o, baseName(name), opt);
  if (/\.asm\.json$/i.test(name) || (err && !/\.part\.json$/i.test(name))) { toast(`Could not read ${name}: ${err || 'it is not an assembly file'}`); return Promise.resolve([]); }
  const p = o && o.kind === 'part' ? fixPart(o) : null;
  if (!p) { toast('Insert Components takes a .part.json file from the Part environment or a STEP file'); return Promise.resolve([]); }
  return insertSrc({ kind: 'part', name: p.name || baseName(name), file: name, feats: p.feats }, opt);
}
// Several files at once (a multi-select in Insert Components, or files dropped on the 3D view), one after another
// so each group lands beside the last. Resolves to all the new items.
export async function insertFiles(files, opt = {}) {
  const out = [];
  for (const f of files) {
    if (!/\.(step|stp|json)$/i.test(f.name)) { toast(`${f.name}: Insert Components takes STEP (.step, .stp), .part.json and .asm.json files`); continue; }
    let text; try { text = await f.text(); } catch (e) { toast(`Could not read ${f.name}: ${e && e.message || e}`); continue; }
    out.push(...await insertFile(f.name, text, out.length ? {} : opt));
  }
  return out;
}

// The assembly as it stands committed: before a simulation started (Reset gives it back) and without a mate
// that is only being previewed in the Mate PropertyManager (Cancel would take it away). Save, Save to
// Library and Export STEP read this, never the preview.
export function committedDoc() {
  if (run.snap0) return JSON.parse(run.snap0);
  if (S.mate && S.mate.orig) return JSON.parse(S.mate.orig);
  return S.doc;
}
// The assembly as a file: components and mates, with the part files they refer to.
export function asmFile() {
  const d = committedDoc();
  const ex = fixExplode(d.explode, d.items), pos = fixPositions(d.positions, d.items);
  // a sub-assembly with no component left is not written
  const subs = subsOf(d).filter(s => d.items.some(i => i.sub === s.id));
  return { app: 'vsim3d', kind: 'assembly', v: 1, title: d.title, items: d.items, mates: d.mates, ...(subs.length ? { subs } : {}), ...(ex ? { explode: ex } : {}), ...(pos.length ? { positions: pos } : {}), parts: srcsOf(d.items) };
}
export function saveAssembly() {
  if (!inAsm()) return;
  download(fileName(S.doc.title, '.asm.json'), JSON.stringify(asmFile(), null, 1), 'application/json');
}
// Open a file in the Assembly environment: an .asm.json replaces the assembly, a part file is inserted.
export function openAsmFile(name, text) {
  let o = null, err = '';
  if (!/\.(step|stp)$/i.test(name)) { try { o = JSON.parse(text); } catch (e) { o = null; err = String(text || '').trim() ? `it is not a valid file (${e && e.message || e})` : 'the file is empty'; } }
  if (o && o.kind === 'assembly') {
    addSrcs(o.parts);
    openAssembly({ doc: { ...o, title: o.title || baseName(name) } });
    const miss = S.doc.items.filter(i => !getSrc(i.src)).length, drop = droppedNote(o);
    if (miss || drop) toast([miss ? `${miss} part${miss > 1 ? 's' : ''} of this assembly ${miss > 1 ? 'are' : 'is'} missing from the file` : '', drop].filter(Boolean).join(' · '));
    return true;
  }
  // an assembly file that can't be read is said so, not taken for a part file
  if (/\.asm\.json$/i.test(name) || (err && /\.json$/i.test(name) && !/\.part\.json$/i.test(name))) { toast(`Could not read ${name}: ${err || 'it is not an assembly file'}`); return false; }
  return insertFile(name, text).then(r => r.length > 0);
}
// What opening a file left out: components the file lists that could not be read, mates whose components
// are gone or that are malformed. '' when nothing was dropped.
function droppedNote(o) {
  const nI = Array.isArray(o.items) ? o.items.length : 0, nM = Array.isArray(o.mates) ? o.mates.length : 0;
  const dI = nI - S.doc.items.length, dM = nM - S.doc.mates.length, out = [];
  if (!Array.isArray(o.items)) out.push('the file lists no components');
  else if (dI > 0) out.push(`${dI} component${dI > 1 ? 's' : ''} that could not be read ${dI > 1 ? 'were' : 'was'} left out`);
  if (dM > 0) out.push(`${dM} mate${dM > 1 ? 's' : ''} on missing or unreadable components ${dM > 1 ? 'were' : 'was'} dropped`);
  return out.join(', ');
}

// The assembly as one STEP file: each component is a placed copy of its part, with its name and color.
// opt.save false: resolves to { text, count } instead of saving the file (the public API).
export function exportAsmStep(opt = {}) {
  if (!inAsm()) return Promise.resolve(false);
  // a mate only previewed is not exported: the parts are read where they stand without it, then the preview comes back
  const pv = !!S.mate;
  if (pv) { S.doc = committedDoc(); world.doc = S.doc; world.rebuild(); }
  let cads, parts, doc = S.doc;
  try {
  cads = doc.items.filter(i => i.type === 'cad' && !i.sup && getSrc(i.src));
  world.root.updateMatrixWorld(true);
  const inv = world.root.matrixWorld.clone().invert();
  parts = cads.map(it => {
    const e = inv.clone().multiply(world.rt.get(it.id).g.matrixWorld).elements;
    const c = parseInt(String(it.color || '#c3c9cf').slice(1), 16);
    const sb = it.sub && subById(doc, it.sub);
    const b = (bodiesOf(it.src) || [])[it.body || 0], pname = b && b.name ? String(b.name) : '';
    return { src: it.src, body: it.body || 0, name: it.name, ...(pname ? { pname } : {}), color: [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255], ...(sb ? { grp: sb.id, gname: sb.name, ginst: subLabel(doc, sb) } : {}),
      m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]] };
  });
  } finally { if (pv) matePreview(); }
  if (!cads.length) { toast('Insert a part before exporting the assembly'); return Promise.resolve(false); }
  const srcs = {}; for (const p of parts) srcs[p.src] = getSrc(p.src);
  return cad('asmStep', { title: doc.title || 'Assembly', parts, srcs }).then(r => {
    if (opt.save !== false) download(fileName(doc.title, '.step'), r.text, 'model/step');
    const sup = doc.items.filter(i => i.sup).length, skip = doc.items.length - cads.length - sup;
    toast(`Exported ${r.count} part${r.count === 1 ? '' : 's'} as a STEP assembly${skip ? ` (${skip} without a part file left out)` : ''}${sup ? ` (${sup} suppressed left out)` : ''}`);
    return opt.save === false ? { text: r.text, count: r.count, skipped: skip, suppressed: sup } : true;
  }).catch(e => { toast('Could not export the STEP file: ' + (e && e.message || e)); return false; });
}
