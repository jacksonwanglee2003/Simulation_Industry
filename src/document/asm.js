// Assembly environment: parts made in the Part environment (or read from .part.json and STEP files) are
// inserted as components, the first one fixed, and positioned with SolidWorks-style mates on their real
// faces and axes. It shares the Component Designer's workspace (mates, DOF, undo) without motion.
// The assembly is saved as .asm.json: its components, mates and the part files they refer to (each part
// is carried in the file too, so it opens on its own), and exported as one STEP assembly.
import { cad } from '../cad/client.js';
import { errorOf } from '../cad/registry.js';
import { S, redoS, run, undoS } from '../core/state.js';
import { KEYASM, KEYPART, store } from '../core/storage.js';
import { fixDef } from '../equipment/catalog.js';
import { download, toast } from '../ui/dialogs.js';
import { mateCancel } from '../ui/mate-manager.js';
import { world } from '../viewport/scene.js';
import { addSrc, addSrcs, getSrc, loadSrc, saveSrcs, srcsOf } from './cad-src.js';
import { enterDesign } from './designer.js';
import { addPreset } from './edit.js';
import { loadDoc, persist } from './lifecycle.js';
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
  return { ...emptyAssembly(String(o && o.title || title || 'Assembly1')), items: d.items.filter(i => i.type === 'cad'), mates: d.mates, ...lib };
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

// Insert every body of a part source as a component (in the Assembly or the Library environment).
// Resolves to the new items ([] if it failed).
export async function insertSrc(src) {
  if (S.mode !== 'design') return [];
  if (locked()) resetSim();
  const key = addSrc(src), bodies = await loadSrc(key);
  if (!bodies || !bodies.length) { toast(`Could not build ${src.name || 'the part'}: ${errorOf(key) || 'no solid body'}`); return []; }
  const out = [];
  bodies.forEach((b, i) => {
    const it = addPreset({ type: 'cad', name: b.name, src: key, body: i, bbox: b.bbox, quiet: i < bodies.length - 1 });
    if (it) out.push(it);
  });
  saveSrcs();
  if (bodies.length > 1) toast(`Inserted ${bodies.length} bodies of ${src.name || 'the STEP file'} as separate parts`);
  return out;
}
// The part open in the Part environment (kept in this browser), or null if it has no solid yet.
export function currentPart() {
  const p = S.part || fixPart(store.get(KEYPART));
  return p && p.feats.some(f => f.t !== 'sketch') ? p : null;
}
export function insertCurrentPart() {
  const p = currentPart();
  if (!p) { toast('The Part environment has no solid part yet. Model one there first.'); return Promise.resolve([]); }
  return insertSrc({ kind: 'part', name: p.name, file: fileName(p.name, '.part.json'), feats: p.feats });
}
// Another copy of a part already in the assembly.
export function insertAgain(key) {
  const s = getSrc(key);
  return s ? insertSrc(s) : Promise.resolve([]);
}
// Insert a part file: .part.json (a part saved from the Part environment) or .step/.stp.
export function insertFile(name, text) {
  if (/\.(step|stp)$/i.test(name)) return insertSrc({ kind: 'step', name: baseName(name), file: name, text });
  let o = null; try { o = JSON.parse(text); } catch { o = null; }
  if (o && o.kind === 'assembly') { toast('That is an assembly file. Use Open to open it.'); return Promise.resolve([]); }
  const p = o && o.kind === 'part' ? fixPart(o) : null;
  if (!p) { toast('Insert Components takes a .part.json file from the Part environment or a STEP file'); return Promise.resolve([]); }
  return insertSrc({ kind: 'part', name: p.name || baseName(name), file: name, feats: p.feats });
}

// The assembly as a file: components and mates, with the part files they refer to.
export function asmFile() {
  const d = run.snap0 ? JSON.parse(run.snap0) : S.doc;
  return { app: 'vsim3d', kind: 'assembly', v: 1, title: d.title, items: d.items, mates: d.mates, parts: srcsOf(d.items) };
}
export function saveAssembly() {
  if (!inAsm()) return;
  download(fileName(S.doc.title, '.asm.json'), JSON.stringify(asmFile(), null, 1), 'application/json');
}
// Open a file in the Assembly environment: an .asm.json replaces the assembly, a part file is inserted.
export function openAsmFile(name, text) {
  let o = null;
  if (!/\.(step|stp)$/i.test(name)) { try { o = JSON.parse(text); } catch { o = null; } }
  if (o && o.kind === 'assembly') {
    addSrcs(o.parts);
    openAssembly({ doc: { ...o, title: o.title || baseName(name) } });
    const miss = S.doc.items.filter(i => !getSrc(i.src)).length;
    if (miss) toast(`${miss} part${miss > 1 ? 's' : ''} of this assembly ${miss > 1 ? 'are' : 'is'} missing from the file`);
    return true;
  }
  return insertFile(name, text).then(r => r.length > 0);
}

// The assembly as one STEP file: each component is a placed copy of its part, with its name and color.
export function exportAsmStep() {
  if (!inAsm()) return Promise.resolve(false);
  const cads = S.doc.items.filter(i => i.type === 'cad' && getSrc(i.src));
  if (!cads.length) { toast('Insert a part before exporting the assembly'); return Promise.resolve(false); }
  world.root.updateMatrixWorld(true);
  const inv = world.root.matrixWorld.clone().invert();
  const parts = cads.map(it => {
    const e = inv.clone().multiply(world.rt.get(it.id).g.matrixWorld).elements;
    const c = parseInt(String(it.color || '#c3c9cf').slice(1), 16);
    return { src: it.src, body: it.body || 0, name: it.name, color: [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255],
      m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]] };
  });
  const srcs = {}; for (const p of parts) srcs[p.src] = getSrc(p.src);
  return cad('asmStep', { title: S.doc.title || 'Assembly', parts, srcs }).then(r => {
    download(fileName(S.doc.title, '.step'), r.text, 'model/step');
    const skip = S.doc.items.length - cads.length;
    toast(`Exported ${r.count} part${r.count === 1 ? '' : 's'} as a STEP assembly${skip ? ` (${skip} without a part file left out)` : ''}`);
    return true;
  }).catch(e => { toast('Could not export the STEP file: ' + (e && e.message || e)); return false; });
}
