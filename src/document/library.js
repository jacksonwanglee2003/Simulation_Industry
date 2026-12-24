// Component library: components saved from the Component Designer.
// library/components.json is bundled into the app at build time and loads every time the app opens.
// Components saved, changed or deleted in the browser are kept in localStorage on top of that file.
// Export Library downloads the whole library as components.json: put it in library/ and rebuild to make
// it the default for everyone who opens the app.
// A component made of parts from the Part environment or STEP files carries those part files (srcs), so
// the library file is complete on its own. In this browser the part files are kept once, by the part
// sources (cad-src.js, in IndexedDB), and the entries in localStorage only name them: a STEP file of a
// few megabytes is not kept twice, and localStorage keeps room for the entries.
import BUNDLED from '../../library/components.json';
import { KEYLIB, store } from '../core/storage.js';
import { fixDef, fixMeta } from '../equipment/catalog.js';
import { SRC, addSrcs, cleanSrc, getSrc, saveSrcs, srcKept, srcReady } from './cad-src.js';

// The part files a component's parts refer to: from the entry itself, or from this browser.
function srcsFor(def, given) {
  const out = {};
  for (const i of def.items) if (i.type === 'cad' && !out[i.src]) { const s = (given && typeof given === 'object' && given[i.src]) || getSrc(i.src); if (s) out[i.src] = cleanSrc(s); }
  return out;
}
const clean = e => {
  if (!e || !e.def || !e.name) return null;
  const def = fixDef(e.def), srcs = srcsFor(def, e.srcs);
  const meta = fixMeta(e.meta || e.def.meta), thumb = typeof e.thumb === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(e.thumb) && e.thumb.length < 80000 ? e.thumb : '';
  return { id: String(e.id || ('u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))), name: String(e.name).slice(0, 80),
    sub: String(e.sub || ''), def, ...(Object.keys(meta).length ? { meta } : {}), ...(thumb ? { thumb } : {}), ...(Number.isFinite(+e.v) && +e.v > 0 ? { v: Math.round(+e.v) } : {}),
    ...(Object.keys(srcs).length ? { srcs } : {}), ...(e.at ? { at: +e.at || 0 } : {}), ...(Number.isInteger(+e.dof) && +e.dof >= 0 && e.dof !== '' && e.dof != null ? { dof: +e.dof } : {}) };
};
// Make the part files of a component (or of every component) known to this browser, so its parts can be built.
export function libUseSrcs(e) { for (const c of e ? [e] : libList()) if (c && c.srcs) addSrcs(c.srcs); }
const bundled = () => (Array.isArray(BUNDLED && BUNDLED.components) ? BUNDLED.components : []).map(clean).filter(Boolean);
// Browser changes: { components: [saved or changed entries], deleted: [ids of bundled entries] }
const local = () => { const o = store.get(KEYLIB) || {}; return { components: (Array.isArray(o.components) ? o.components : []).map(clean).filter(Boolean), deleted: Array.isArray(o.deleted) ? o.deleted.map(String) : [] }; };
// Entries are written without the part files this browser keeps as sources (they are filled in again on read).
const slim = c => {
  if (!c.srcs) return c;
  const rest = Object.fromEntries(Object.entries(c.srcs).filter(([k]) => !SRC.has(k)));
  const { srcs, ...o } = c; return Object.keys(rest).length ? { ...o, srcs: rest } : o;
};
let err = '';
// Why the last libSave / libRename … failed ('' if it did not).
export const libError = () => err;
const put = o => { err = ''; const ok = store.set(KEYLIB, { components: o.components.map(slim), deleted: o.deleted }); if (!ok) err = 'full'; saveSrcs(); return ok; };
// Entries an older version saved with their part files inside: hand the files to the part sources, and
// once those are kept, write the entries again without them.
srcReady().then(() => {
  const o = store.get(KEYLIB); if (!o || !Array.isArray(o.components) || !o.components.some(c => c && c.srcs)) return;
  for (const c of o.components) if (c && c.srcs) addSrcs(c.srcs);
  saveSrcs().then(ok => { if (ok && o.components.every(c => !c || !c.srcs || Object.keys(c.srcs).every(srcKept))) put(local()); });
});

// The text a search looks through: name, summary, category, description, maker, part number and tags.
export const libText = c => [c.name, c.sub, ...(c.meta ? [c.meta.cat, c.meta.desc, c.meta.maker, c.meta.pn, c.meta.tags] : [])].filter(Boolean).join(' ');
export const libSummary = def => {
  const n = def.items.length, d = def.drivers.length;
  return `${n} part${n === 1 ? '' : 's'} · ${d ? `${d} motion${d === 1 ? '' : 's'}` : 'no motion'}`;
};
// Every component: bundled ones first (unless deleted or changed here), then the ones saved here.
export function libList() {
  const L = local(), mine = new Map(L.components.map(c => [c.id, c])), out = [];
  for (const c of bundled()) if (!L.deleted.includes(c.id)) out.push(mine.has(c.id) ? { ...mine.get(c.id), src: 'file' } : { ...c, src: 'file' });
  for (const c of L.components) if (!out.some(o => o.id === c.id)) out.push({ ...c, src: 'local' });
  return out.map(c => ({ ...c, sub: c.sub || libSummary(c.def) }));
}
export const libGet = id => libList().find(c => c.id === id) || null;
export function libSave(entry, { keepVersion = false } = {}) {
  const e = clean(entry); if (!e) return null;
  e.sub = libSummary(e.def); e.at = Date.now();
  // every save is a new version, so copies placed in a line can tell that the library has a newer one
  const prev = libGet(e.id); e.v = keepVersion && e.v ? e.v : Math.max(prev && prev.v || 0, e.v || 0) + 1;
  const L = local();
  L.components = L.components.filter(c => c.id !== e.id).concat(e);
  L.deleted = L.deleted.filter(id => id !== e.id);
  libUseSrcs(e); // its part files are kept as part sources
  return put(L) ? e : null;
}
export function libDelete(id) {
  const L = local();
  L.components = L.components.filter(c => c.id !== id);
  if (bundled().some(c => c.id === id) && !L.deleted.includes(id)) L.deleted.push(id);
  return put(L);
}
// Rename an entry, and set its category if one is given (same version: its parts did not change).
// Returns the entry, or null.
export function libRename(id, name, cat) {
  const c = libGet(id), n = String(name || '').trim(); if (!c || !n) return null;
  const { src, ...e } = c, meta = cat == null ? e.meta : { ...(e.meta || {}), cat: String(cat) };
  return libSave({ ...e, name: n, meta }, { keepVersion: true });
}
// A copy of an entry under a new id and name, version 1. Returns the new entry, or null.
export function libDuplicate(id, name) {
  const c = libGet(id); if (!c) return null;
  const taken = new Set(libList().map(x => x.name));
  let n = String(name || '').trim() || `${c.name} (copy)`; if (taken.has(n)) { let i = 2; while (taken.has(`${n} ${i}`)) i++; n = `${n} ${i}`; }
  const { src, id: _, v, at, ...e } = c; return libSave({ ...e, name: n, def: JSON.parse(JSON.stringify(c.def)) });
}
// How big an entry is: its definition, picture and part files, in bytes (as text).
export function libSize(c) {
  let n = JSON.stringify(c.def).length + (c.thumb ? c.thumb.length : 0);
  for (const s of Object.values(c.srcs || {})) n += s.text ? s.text.length : JSON.stringify(s.feats || []).length;
  return n;
}
// The library file: what Export Library downloads and what library/components.json holds.
export const libFile = () => ({ app: 'vsim3d', kind: 'library', v: 1, components: libList().map(({ src, ...c }) => c) });
// Add the components of a library file (or a single component file). Returns how many were added.
export function libImport(o) {
  const list = o && o.kind === 'library' && Array.isArray(o.components) ? o.components
    : o && o.kind === 'component' ? [{ id: o.id, name: o.title || 'Component', def: o, srcs: o.parts }] : null;
  if (!list) return -1;
  let n = 0; for (const c of list) { const e = libSave(c, { keepVersion: true }); if (e) { libUseSrcs(e); n++; } }
  return n;
}
