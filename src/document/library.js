// Component library: components saved from the Component Designer.
// library/components.json is bundled into the app at build time and loads every time the app opens.
// Components saved, changed or deleted in the browser are kept in localStorage on top of that file.
// Export Library downloads the whole library as components.json: put it in library/ and rebuild to make
// it the default for everyone who opens the app.
import BUNDLED from '../../library/components.json';
import { KEYLIB, store } from '../core/storage.js';
import { fixDef } from '../equipment/catalog.js';

const clean = e => e && e.def && e.name ? {
  id: String(e.id || ('u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))), name: String(e.name).slice(0, 80),
  sub: String(e.sub || ''), def: fixDef(e.def), ...(e.at ? { at: +e.at || 0 } : {}),
} : null;
const bundled = () => (Array.isArray(BUNDLED && BUNDLED.components) ? BUNDLED.components : []).map(clean).filter(Boolean);
// Browser changes: { components: [saved or changed entries], deleted: [ids of bundled entries] }
const local = () => { const o = store.get(KEYLIB) || {}; return { components: (Array.isArray(o.components) ? o.components : []).map(clean).filter(Boolean), deleted: Array.isArray(o.deleted) ? o.deleted.map(String) : [] }; };
const put = o => store.set(KEYLIB, o);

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
export function libSave(entry) {
  const e = clean(entry); if (!e) return null;
  e.sub = libSummary(e.def); e.at = Date.now();
  const L = local();
  L.components = L.components.filter(c => c.id !== e.id).concat(e);
  L.deleted = L.deleted.filter(id => id !== e.id);
  put(L); return e;
}
export function libDelete(id) {
  const L = local();
  L.components = L.components.filter(c => c.id !== id);
  if (bundled().some(c => c.id === id) && !L.deleted.includes(id)) L.deleted.push(id);
  put(L);
}
// The library file: what Export Library downloads and what library/components.json holds.
export const libFile = () => ({ app: 'vsim3d', kind: 'library', v: 1, components: libList().map(({ src, ...c }) => c) });
// Add the components of a library file (or a single component file). Returns how many were added.
export function libImport(o) {
  const list = o && o.kind === 'library' && Array.isArray(o.components) ? o.components
    : o && o.kind === 'component' ? [{ id: o.id, name: o.title || 'Component', def: o }] : null;
  if (!list) return -1;
  let n = 0; for (const c of list) if (libSave(c)) n++;
  return n;
}
