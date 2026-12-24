// Library environment: a component starts from an assembly (.asm.json), a STEP file or a component file.
// Its parts keep the places the file gave them; the first one is fixed. Mates take away degrees of
// freedom, the ones left free get a motion (limits, speed, acceleration), Play tests it and Save to
// Library keeps it, with the part files it uses, in My Components.
import { errorOf } from '../cad/registry.js';
import { S } from '../core/state.js';
import { newItem } from '../equipment/catalog.js';
import { toast } from '../ui/dialogs.js';
import { addSrc, addSrcs, getSrc, loadSrc, saveSrcs } from './cad-src.js';
import { openDesigner } from './designer.js';
import { libGet } from './library.js';

const baseName = f => String(f || '').replace(/\.(part\.json|asm\.json|component\.json|json|step|stp)$/i, '') || 'Component';
export const inLib = () => S.mode === 'design' && !!S.design && S.design.env !== 'asm';

// A STEP file as a component: one part per body, where the file put it, the first one fixed.
export async function stepComponent(name, text) {
  const key = addSrc({ kind: 'step', name: baseName(name), file: name, text }), bodies = await loadSrc(key);
  if (!bodies || !bodies.length) { toast(`Could not read ${name}: ${errorOf(key) || 'no solid body'}`); return null; }
  saveSrcs();
  const items = bodies.map((b, i) => ({ ...newItem('cad', { name: b.name, src: key, body: i }), ...(i ? {} : { fixed: 1 }) }));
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
  const d = JSON.parse(JSON.stringify(S.doc));
  // an assembly opened from a library component goes back to that component: its motions, mounting face
  // and properties come along where their parts are still there, and Save to Library updates it
  const e = d.fromLib && libGet(d.fromLib.id), ids = new Set(d.items.map(i => i.id));
  const from = e ? { lib: e.id, meta: e.meta, drivers: (e.def.drivers || []).filter(v => ids.has(v.part)), ...(e.def.mount && ids.has(e.def.mount.part) ? { mount: e.def.mount } : {}) } : { drivers: [] };
  openDesigner({ comp: { title: d.title, items: d.items, mates: d.mates, ...from } });
  toast(`${d.title} is in the Library environment · select a part and click Add motion on a free degree of freedom${e ? ` · Save to Library updates ${e.name}` : ''}`);
  return true;
}
