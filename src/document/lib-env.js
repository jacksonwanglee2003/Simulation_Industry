// Library environment: a component starts from an assembly (.asm.json), a STEP file or a component file.
// Its parts keep the places the file gave them; the first one is fixed. Mates take away degrees of
// freedom, the ones left free get a motion (limits, speed, acceleration), Play tests it and Save to
// Library keeps it, with the part files it uses, in My Components.
import * as THREE from 'three';
import { errorOf, instOf } from '../cad/registry.js';
import { S } from '../core/state.js';
import { newItem } from '../equipment/catalog.js';
import { toast } from '../ui/dialogs.js';
import { addSrc, addSrcs, getSrc, loadSrc, saveSrcs } from './cad-src.js';
import { openDesigner } from './designer.js';
import { committedDoc } from './asm.js';
import { subsOf } from '../mates/sub.js';
import { libGet } from './library.js';

const baseName = f => String(f || '').replace(/\.(part\.json|asm\.json|component\.json|json|step|stp)$/i, '') || 'Component';
export const inLib = () => S.mode === 'design' && !!S.design && S.design.env !== 'asm';

// A component's pose from a 3x4 row-major placement (as the STEP reader gives it): position (mm) and ZYX
// Euler angles (degrees), as the Assembly environment places the parts of a STEP assembly.
function poseOf(m) {
  const M = new THREE.Matrix4().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, new THREE.Vector3());
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), r = (x, k) => { const v = Math.round(x * k) / k; return Math.abs(v) < 1e-9 ? 0 : v; };
  return { pos: [p.x, p.y, p.z].map(x => r(x, 1e4)), rot: [e.x, e.y, e.z].map(a => r(a * 180 / Math.PI, 1e6)) };
}
const hex = c => Array.isArray(c) && c.length >= 3 ? '#' + c.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, +x || 0)) * 255).toString(16).padStart(2, '0')).join('') : null;
// A STEP file as a component: read with its assembly structure (xcaf), one part per placed instance with the
// placement, name and color the file gives it (a body used twice is two parts of one body); a plain STEP
// file gives one part per body. The first part is fixed.
export async function stepComponent(name, text) {
  const key = addSrc({ kind: 'step', xcaf: 1, name: baseName(name), file: name, text }), bodies = await loadSrc(key);
  if (!bodies || !bodies.length) { toast(`Could not read ${name}: ${errorOf(key) || 'no solid body'}`); return null; }
  saveSrcs();
  const inst = instOf(key);
  const items = (inst || bodies.map((b, i) => ({ body: i, name: bodies.length === 1 ? baseName(name) : b.name, m: null, color: b.color }))).map((x, i) => {
    const it = newItem('cad', { name: x.name || baseName(name), src: key, body: x.body, color: hex(x.color || (bodies[x.body] || {}).color) || undefined });
    if (x.m) Object.assign(it, poseOf(x.m));
    return i ? it : { ...it, fixed: 1 };
  });
  return { title: baseName(name), items, mates: [], drivers: [] };
}
const missing = () => {
  const n = S.doc.items.filter(i => i.type === 'cad' && !getSrc(i.src)).length;
  if (n) toast(`${n} part${n > 1 ? 's' : ''} of this file ${n > 1 ? 'are' : 'is'} missing their part file`);
};

// Open a file in the Library environment: a STEP file, an .asm.json or a .component.json.
// Resolves to true when it opened.
export async function openLibFile(name, text) {
  if (/\.(step|stp)$/i.test(name)) {
    const c = await stepComponent(name, text); if (!c) return false;
    openDesigner({ comp: c });
    toast(`Opened ${c.title} · ${c.items.length} part${c.items.length === 1 ? '' : 's'}${c.items.length > 1 ? ' as the file placed them' : ''} · add mates, then Add motion on what is still free`);
    return true;
  }
  let o = null; try { o = JSON.parse(text); } catch { o = null; }
  if (o && o.kind === 'part') { toast('That is a part file. Insert it with Insert Components.'); return false; }
  const parts = o && Array.isArray(o.items) && o.items.every(i => i && (i.type === 'part' || i.type === 'cad'));
  if (!o || !(o.kind === 'assembly' || o.kind === 'component' || (parts && !o.kind))) { toast('The Library environment opens .asm.json, STEP and .component.json files'); return false; }
  addSrcs(o.parts);
  const asm = o.kind === 'assembly';
  openDesigner({ comp: { ...o, kind: 'component', drivers: asm ? [] : o.drivers, title: String(o.title || baseName(name)), lib: undefined } });
  if (asm) toast(`Opened assembly ${S.doc.title} · its free degrees of freedom can take a motion`);
  missing();
  return true;
}

// The assembly open in the Assembly environment, opened in the Library environment to give it motion.
export function asmToLibrary() {
  if (!S.design || S.design.env !== 'asm') return false;
  if (!S.doc.items.length) { toast('Insert parts and mate them before adding motion'); return false; }
  // the assembly as it is committed: a mate or a move only previewed (or where a test left it) stays behind
  const d = JSON.parse(JSON.stringify(committedDoc()));
  // an assembly opened from a library component goes back to that component: its motions, mounting face
  // and properties come along where their parts are still there, and Save to Library updates it
  const e = d.fromLib && libGet(d.fromLib.id), ids = new Set(d.items.map(i => i.id));
  const from = e ? { lib: e.id, meta: e.meta, drivers: (e.def.drivers || []).filter(v => ids.has(v.part)), ...(e.def.mount && ids.has(e.def.mount.part) ? { mount: e.def.mount } : {}) } : { drivers: [] };
  // its sub-assemblies come along: a rigid one is one body in the Library environment too
  // and so do its exploded view and saved positions, kept with the component
  // it keeps the entry's name (the assembly's own title may differ: the entry could be saved under another
  // name), so Save to Library there does not rename the entry; the user can still rename it in the title box
  openDesigner({ comp: { title: e ? e.name : d.title, items: d.items, mates: d.mates, ...(subsOf(d).length ? { subs: d.subs } : {}), ...(d.explode ? { explode: d.explode } : {}), ...(d.positions ? { positions: d.positions } : {}), ...from } });
  toast(`${e ? e.name : d.title} is in the Library environment · select a part and click Add motion on a free degree of freedom${e ? ` · Save to Library updates ${e.name}` : ''}`);
  return true;
}
