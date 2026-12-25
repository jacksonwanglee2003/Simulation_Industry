// Component library: components saved from the Component Designer.
// library/components.json is bundled into the app at build time and loads every time the app opens.
// Components saved, changed or deleted in the browser are kept on top of that file: in IndexedDB (one
// record per entry, with its picture), or in localStorage where the browser has no IndexedDB. The app
// reads the copy in memory at once and writes go out in the background; entries an older version kept in
// localStorage move to IndexedDB. Export Library downloads the whole library as components.json: put it
// in library/ and rebuild to make it the default for everyone who opens the app.
// A component made of parts from the Part environment or STEP files carries those part files (srcs), so
// the library file is complete on its own. In this browser the part files are kept once, by the part
// sources (cad-src.js), and the entries kept here only name them: a STEP file of a few megabytes is not
// kept twice.
import BUNDLED from '../../library/components.json';
import { idb } from '../core/idb.js';
import { KEYLIB, store, storeFull } from '../core/storage.js';
import { fixDef, fixMeta } from '../equipment/catalog.js';
import { logicOf } from '../simulation/logic.js';
import { SRC, addSrcs, cleanSrc, getSrc, saveSrcs, STASH_HIDDEN, srcFull, srcKept, srcMode, srcStash, srcUser, srcsOf, srcsSaved } from './cad-src.js';

// The part files a component's parts refer to: from the entry itself, or from this browser.
function srcsFor(def, given) {
  const out = {};
  for (const i of def.items) if (i.type === 'cad' && !out[i.src]) { const s = (given && typeof given === 'object' && given[i.src]) || getSrc(i.src); if (s) out[i.src] = cleanSrc(s); }
  return out;
}
const THUMB = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const clean = e => {
  if (!e || !e.def || !e.name) return null;
  const def = fixDef(e.def), srcs = srcsFor(def, e.srcs);
  const meta = fixMeta(e.meta || e.def.meta), thumb = typeof e.thumb === 'string' && THUMB.test(e.thumb) && e.thumb.length < 80000 ? e.thumb : '';
  return { id: String(e.id || ('u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))), name: String(e.name).slice(0, 80),
    sub: String(e.sub || ''), def, ...(Object.keys(meta).length ? { meta } : {}), ...(thumb ? { thumb } : {}), ...(Number.isFinite(+e.v) && +e.v > 0 ? { v: Math.round(+e.v) } : {}),
    ...(Object.keys(srcs).length ? { srcs } : {}), ...(e.at ? { at: +e.at || 0 } : {}), ...(Number.isInteger(+e.dof) && +e.dof >= 0 && e.dof !== '' && e.dof != null ? { dof: +e.dof } : {}),
    ...(Number.isInteger(+e.mdof) && +e.mdof >= 0 && e.mdof !== '' && e.mdof != null ? { mdof: +e.mdof } : {}) };
};
// Make the part files of a component (or of every component) known to this browser, so its parts can be built.
export function libUseSrcs(e) { for (const c of e ? [e] : libList()) if (c && c.srcs) addSrcs(c.srcs); }
const bundled = () => (Array.isArray(BUNDLED && BUNDLED.components) ? BUNDLED.components : []).map(clean).filter(Boolean);
// Entries are kept without the part files this browser keeps as sources (they are filled in again on read).
const slim = c => {
  if (!c.srcs) return c;
  const rest = Object.fromEntries(Object.entries(c.srcs).filter(([k]) => !SRC.has(k)));
  const { srcs, ...o } = c; return Object.keys(rest).length ? { ...o, srcs: rest } : o;
};
// An entry as it is written: without the part files this browser keeps, but carrying those it has not kept
// (yet): still on their way to IndexedDB when the page is closed, or refused because the storage is full.
// skip: keys kept some other way (the copy the part sources put aside in localStorage).
const keepOwn = (j, skip) => {
  const c = JSON.parse(j), own = {};
  for (const i of (c.def && c.def.items) || []) if (i.type === 'cad' && i.src && !own[i.src] && !srcKept(i.src) && !(skip && skip.has(i.src)) && SRC.has(i.src)) own[i.src] = SRC.get(i.src);
  return Object.keys(own).length ? { ...c, srcs: { ...(c.srcs || {}), ...own } } : c;
};
const atOf = j => { try { return +JSON.parse(j).at || 0; } catch (_) { return 0; } };

// ---- the browser's changes, in memory: id → entry as text (saved or changed entries, in the order saved),
// and the ids of bundled entries deleted here
const mem = { comps: new Map(), deleted: [] };
let mode = 'wait'; // where they are kept: 'wait' until IndexedDB answers, then 'idb' or 'local'
let gen = 0; // counts changes, for whoever caches what the library lists
let lastAt = 0; // save times only go up, so the order entries were saved in survives a reload
const gone = new Set(); // ids deleted before IndexedDB answered, so its copy does not bring them back
// Version history: the last HIST versions of each entry before its current one (id → entries, oldest first,
// kept as written: without the part files this browser keeps). In IndexedDB under 'libver:' + id; where the
// browser has none, for this session only (localStorage is too small for it).
const HIST = 5, hist = new Map();
const histAdd = (id, list) => {
  const by = new Map(); for (const c of (hist.get(id) || []).concat(list)) if (c && c.def) by.set(c.v || 1, c);
  const out = [...by.values()].sort((a, b) => (a.v || 1) - (b.v || 1)).slice(-HIST);
  if (out.length) hist.set(id, out); else hist.delete(id);
};
const fromLocal = o => {
  let carried = false;
  for (const c of Array.isArray(o && o.components) ? o.components : []) {
    const e = clean(c); if (!e) continue;
    if (c.srcs && Object.keys(c.srcs).length) { addSrcs(c.srcs); carried = true; } // an older version kept the part files inside
    mem.comps.delete(e.id); mem.comps.set(e.id, JSON.stringify(slim(e))); lastAt = Math.max(lastAt, e.at || 0);
  }
  for (const id of Array.isArray(o && o.deleted) ? o.deleted : []) if (!mem.deleted.includes(String(id))) mem.deleted.push(String(id));
  return carried;
};
const carried = fromLocal(store.get(KEYLIB));
const local = () => ({ components: [...mem.comps.values()].map(j => clean(JSON.parse(j))).filter(Boolean), deleted: mem.deleted.slice() });

let err = '';
// Why the last libSave / libRename … failed ('' if it did not).
export const libError = () => err;
// localStorage, as the library is kept without IndexedDB (and until IndexedDB answers). Answers whether it was kept.
const putLocal = () => store.set(KEYLIB, { components: [...mem.comps.values()].map(j => JSON.parse(j)), deleted: mem.deleted });
// Keep the changes: at once in localStorage, or in the background in IndexedDB.
function put() {
  err = ''; gen++;
  saveSrcs();
  if (mode === 'idb') { persist(); return true; }
  const ok = putLocal(); if (!ok) err = 'full';
  return ok;
}

// ---- IndexedDB: one record per entry ('lib:' + id) and the deleted ids ('libdel')
const written = new Map(); // key → text of what IndexedDB holds
let chain = Promise.resolve(), queued = false, failed = false, pending = false;
function persist() {
  pending = true;
  if (!queued) { queued = true; chain = chain.then(() => ready).then(flush, flush); }
  return chain;
}
// The promise of the last write (tests, Export).
export const libSaved = () => chain;
async function flush() {
  queued = false;
  if (mode !== 'idb') { pending = false; return true; }
  await srcsSaved(); // the part files first, so an entry never names a file that is not kept
  // an entry whose part file could not be kept carries it (if that does not fit either, it goes without)
  const own = new Map([...mem.comps].map(([id, j]) => ['lib:' + id, JSON.stringify(keepOwn(j))]));
  const slimW = new Map([...mem.comps].map(([id, j]) => ['lib:' + id, j]));
  let want = own, puts, dels;
  const plan = w => { w.set('libdel', JSON.stringify(mem.deleted)); for (const [id, l] of hist) w.set('libver:' + id, JSON.stringify(l)); puts = [...w].filter(([k, j]) => written.get(k) !== j); dels = [...written.keys()].filter(k => !w.has(k)); };
  plan(want);
  try {
    try { await idb.write(puts.map(([k, j]) => [k, JSON.parse(j)]), dels); }
    catch (e) { if ([...own].every(([k, j]) => slimW.get(k) === j)) throw e; want = slimW; plan(want); await idb.write(puts.map(([k, j]) => [k, JSON.parse(j)]), dels); }
    for (const [k, j] of puts) written.set(k, j); for (const k of dels) written.delete(k);
    if (!queued) pending = false;
    try { if (localStorage.getItem(KEYLIB) != null) localStorage.removeItem(KEYLIB); } catch (_) { } // moved to IndexedDB
    failed = false; return true;
  } catch (e) {
    // nothing is lost while the page is open: the entries stay in memory, and the page says how to keep them
    err = 'full';
    if (!failed) { failed = true; storeFull(KEYLIB, e); }
    return false;
  }
}
// The entries IndexedDB holds, merged with those read from localStorage (an older version's, or saved
// before IndexedDB answered): the newer copy of an entry wins. A first write then moves them over.
const ready = (async () => {
  let rows = null;
  try { rows = await idb.entries('lib'); } catch (_) { rows = null; }
  if (!rows) { mode = 'local'; return; }
  mode = 'idb';
  for (const [k, v] of rows) {
    written.set(k, JSON.stringify(v));
    if (k.startsWith('libver:')) { const id = k.slice(7); if (!gone.has(id) && Array.isArray(v)) histAdd(id, v.map(clean).filter(Boolean).map(slim)); continue; }
    if (k === 'libdel') { for (const id of Array.isArray(v) ? v.map(String) : []) if (!mem.deleted.includes(id) && !mem.comps.has(id) && !gone.has(id)) mem.deleted.push(id); continue; }
    if (!k.startsWith('lib:')) continue;
    const id = k.slice(4); if (gone.has(id)) continue;
    const e = clean(v); if (!e) continue;
    if (e.srcs) addSrcs(e.srcs);
    const mine = mem.comps.get(id); if (mine && atOf(mine) >= (e.at || 0)) continue;
    mem.comps.set(id, JSON.stringify(slim(e))); lastAt = Math.max(lastAt, e.at || 0);
  }
  // in the order they were saved, as localStorage keeps them
  const all = [...mem.comps].sort((a, b) => atOf(a[1]) - atOf(b[1])); mem.comps.clear(); for (const [id, j] of all) mem.comps.set(id, j);
  gen++;
  persist();
})();
// Resolves once the entries kept in this browser have been read (IndexedDB answers a moment after the page opens).
export const libReady = () => ready;
// Where the library is kept: 'wait', 'idb' or 'local'.
export const libMode = () => mode;
export const libGen = () => gen;
// Entries an older version saved with their part files inside: once the files are kept as sources, the
// entries are written again without them.
if (carried) ready.then(() => saveSrcs()).then(ok => { if (ok) { gen++; if (mode === 'idb') persist(); else putLocal(); } });
// The library's entries name part files: they are kept as long as an entry names them.
// So do the bundled components (library/components.json), which carry their own copy.
let bundledKeys = null;
srcUser({ text: () => { if (bundledKeys == null) bundledKeys = bundled().flatMap(c => c.def.items.map(i => i.src || '')).join(' '); return [...mem.comps.values(), bundledKeys, ...[...hist.values()].map(l => JSON.stringify(l))].join('\n'); }, ready });
// The page is closed or hidden while a write is still on its way: start it now, and keep a copy in
// localStorage too (read back and merged on the next start).
// Closed (not only hidden), an entry carries the part files that are not kept yet and that the part sources
// could not put aside either.
function flushNow(closed) {
  if (mode !== 'idb' || !pending) return;
  persist();
  const skip = closed ? srcStash() : srcStash(STASH_HIDDEN);
  const put = own => localStorage.setItem(KEYLIB, JSON.stringify({ components: [...mem.comps.values()].map(j => own ? keepOwn(j, skip) : JSON.parse(j)), deleted: mem.deleted }));
  try { put(closed); } catch (_) { try { put(false); } catch (_) { } }
}
try {
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => flushNow(true));
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(false); });
} catch (_) { }

// The part files an entry's parts need that this browser does not have (keys): the entry is listed but
// cannot be built. With unkept, those it has only in memory because its storage refused them (they are gone
// once the page is closed).
export function libMissing(c, unkept = false) {
  const keys = [...new Set(((c && c.def && c.def.items) || []).filter(i => i.type === 'cad' && i.src).map(i => i.src))];
  if (unkept) return srcFull() ? keys.filter(k => SRC.has(k) && !srcKept(k)) : [];
  if (srcMode() === 'wait') return []; // the part files kept in IndexedDB are not read yet
  return keys.filter(k => !getSrc(k) && !(c.srcs && c.srcs[k]));
}
// "its part file gearbox.step" / "its 2 part files (a.step, b.step)", for messages.
export function missingNote(keys, c) {
  const nm = k => { const s = getSrc(k) || (c && c.srcs && c.srcs[k]); if (s) return s.file || s.name; const it = c && c.def.items.find(i => i.src === k); return it ? `of ${it.name}` : null; };
  const names = keys.map(nm).filter(Boolean);
  return keys.length === 1 ? `its part file${names[0] ? ' ' + names[0] : ''}` : `its ${keys.length} part files${names.length ? ` (${names.slice(0, 4).join(', ')}${names.length > 4 ? ', …' : ''})` : ''}`;
}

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
// What a save is told about the component open in the designer when the caller does not say it: the
// mechanism's degrees of freedom (mdof), which lib-asm.js counts from the solver's DOF of the open document.
const onSave = [];
export const libOnSave = fn => { onSave.push(fn); };
export function libSave(entry, { keepVersion = false } = {}) {
  const e = clean(entry); if (!e) return null;
  if (e.mdof == null) for (const fn of onSave) { const x = fn(e); if (Number.isInteger(x) && x >= 0) e.mdof = x; }
  // a save that does not say what the exploded view and saved positions are (the Library environment does
  // not show them) keeps the entry's, for the parts still there; Save to Library in the Assembly says
  const had = libGet(e.id), d0 = entry.def || {};
  if (had && !('explode' in d0) && !('positions' in d0)) {
    const kept = fixDef({ ...e.def, explode: had.def.explode, positions: had.def.positions });
    if (kept.explode) e.def.explode = kept.explode; if (kept.positions) e.def.positions = kept.positions;
  }
  e.sub = libSummary(e.def); e.at = lastAt = Math.max(Date.now(), lastAt + 1);
  // every save is a new version, so copies placed in a line can tell that the library has a newer one
  const prev = libGet(e.id); e.v = keepVersion && e.v ? e.v : Math.max(prev && prev.v || 0, e.v || 0) + 1;
  libUseSrcs(e); // its part files are kept as part sources
  const before = mem.comps.get(e.id), delBefore = mem.deleted.slice(), histBefore = hist.get(e.id);
  // a new version: the one it replaces goes into the entry's version history
  if (prev && (prev.v || 1) !== e.v) { const { src, ...p } = prev; histAdd(e.id, [slim(p)]); }
  mem.comps.delete(e.id); mem.comps.set(e.id, JSON.stringify(slim(e)));
  mem.deleted = mem.deleted.filter(id => id !== e.id); gone.delete(e.id);
  if (put()) return e;
  // not kept: the library stays as it was
  mem.comps.delete(e.id); if (before) mem.comps.set(e.id, before); mem.deleted = delBefore; gen++;
  if (histBefore) hist.set(e.id, histBefore); else hist.delete(e.id);
  return null;
}
export function libDelete(id) { return libDeleteMany([id]); }
// Delete several entries at once (one write). Answers whether it was kept.
export function libDeleteMany(ids) {
  const B = new Set(bundled().map(c => c.id));
  for (const id of ids) {
    mem.comps.delete(id); if (mode === 'wait') gone.add(id);
    if (B.has(id) && !mem.deleted.includes(id)) mem.deleted.push(id);
    hist.delete(id);
  }
  favDrop(ids);
  return put();
}
// Rename an entry, and set its category if one is given (same version: its parts did not change).
// Returns the entry, or null.
export function libRename(id, name, cat) {
  const c = libGet(id), n = String(name || '').trim(); if (!c || !n) return null;
  const { src, ...e } = c, meta = cat == null ? e.meta : { ...(e.meta || {}), cat: String(cat) };
  return libSave({ ...e, name: n, meta }, { keepVersion: true });
}
// Change an entry's name and properties (category, description, tags, maker, part number); the same
// version, as its parts did not change. Returns the entry, or null.
export function libEditProps(id, { name, ...m } = {}) {
  const c = libGet(id); if (!c) return null;
  const n = name == null ? c.name : String(name).trim(); if (!n) return null;
  const { src, ...e } = c, meta = { ...(e.meta || {}) };
  for (const k of ['cat', 'desc', 'tags', 'maker', 'pn']) if (m[k] != null) meta[k] = String(m[k]);
  return libSave({ ...e, name: n, meta: fixMeta(meta) }, { keepVersion: true });
}
// An entry as it was at version v: the entry itself when that is its version, else from its history (null if
// that version is not kept).
export function libAt(id, v) {
  const c = libGet(id); if (!c) return null;
  if ((c.v || 1) === +v) return c;
  const o = (hist.get(id) || []).find(x => (x.v || 1) === +v); return o ? { ...o, id } : null;
}
// The earlier versions of an entry kept in its history, newest first: [{ v, at, parts, motions, dof }].
export const libVersions = id => (hist.get(id) || []).slice().reverse().map(c => ({ v: c.v || 1, at: c.at || 0, parts: c.def.items.length, motions: (c.def.drivers || []).length, ...(Number.isInteger(c.dof) ? { dof: c.dof } : {}) }));
// Revert to version v: its parts, mates, motions and picture come back as a new version (so copies placed in
// a line see a newer one, and the version it replaces stays in the history). Name and properties stay as they
// are now. Returns the entry, or null.
export function libRevert(id, v) {
  const cur = libGet(id), old = (hist.get(id) || []).find(c => (c.v || 1) === +v); if (!cur || !old) return null;
  const { src, ...e } = cur;
  return libSave({ ...e, def: { explode: null, positions: null, ...JSON.parse(JSON.stringify(old.def)) }, thumb: old.thumb || '', dof: Number.isInteger(old.dof) ? old.dof : undefined, mdof: Number.isInteger(old.mdof) ? old.mdof : undefined, srcs: { ...(old.srcs || {}) } });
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
// What the library keeps in this browser: { mode, n (entries saved or changed here), bytes (as text, without part files) }.
export function libStats() {
  let bytes = 0; for (const j of mem.comps.values()) bytes += j.length;
  return { mode, n: mem.comps.size, bytes };
}

// ---- favourites (a preference of this browser, kept in localStorage)
const KEYFAV = 'vsim3d-libfav';
const favs = new Set((Array.isArray(store.get(KEYFAV)) ? store.get(KEYFAV) : []).map(String));
const favPut = () => { try { localStorage.setItem(KEYFAV, JSON.stringify([...favs])); } catch (_) { } };
function favDrop(ids) { let n = 0; for (const id of ids) if (favs.delete(id)) n++; if (n) favPut(); }
export const libFav = id => favs.has(id);
// Mark or unmark a favourite (on: true / false, or toggle). Answers whether it is one now.
export function libToggleFav(id, on) { const v = on == null ? !favs.has(id) : !!on; if (v) favs.add(id); else favs.delete(id); favPut(); return v; }

// ---- files
const strip = ({ src, ...c }) => c;
// The library file: what Export Library downloads and what library/components.json holds (with ids, only those).
export const libFile = ids => ({ app: 'vsim3d', kind: 'library', v: 1, components: libList().filter(c => !ids || ids.includes(c.id)).map(strip) });
// Pack and Go for a line: the line, the library components placed in it (with their part files) and every
// part file its components use, in one file that opens on its own in another browser.
export function linePack(doc) {
  const items = (doc.items || []).filter(i => !i.spawned), ids = new Set(items.map(i => i.id));
  const libIds = new Set(items.filter(i => i.type === 'custom' && i.lib).map(i => i.lib));
  const comps = libList().filter(c => libIds.has(c.id)).map(strip);
  const mates = (doc.mates || []).filter(m => ['a', 'b', 'c', 'd'].every(k => !m[k] || ids.has(m[k].id)));
  const parts = srcsOf(items);
  return { app: 'vsim3d', kind: 'pack', v: 1, title: doc.title, line: { app: 'vsim3d', v: 2, title: doc.title, items, mates, ...logicOf(doc) }, components: comps, ...(Object.keys(parts).length ? { parts } : {}) };
}
// The components a file holds: a library file, a component file or a Pack and Go file. null if it holds none.
export function fileComponents(o) {
  if (o && (o.kind === 'library' || o.kind === 'pack') && Array.isArray(o.components)) {
    const parts = o.parts && typeof o.parts === 'object' ? o.parts : null;
    return o.components.map(c => parts && c && !c.srcs ? { ...c, srcs: parts } : c);
  }
  if (o && o.kind === 'component') return [{ id: o.id, name: o.title || 'Component', def: o, meta: o.meta, v: o.lv, thumb: o.thumb, srcs: o.parts }];
  return null;
}
// What an entry is made of, to tell whether two copies are the same (not when or how often it was saved).
const body = c => JSON.stringify([c.name, c.def, c.meta || {}]);
// What importing a file would do: { add, update (the file has a newer version), same (already here),
// conflict: [{ inc, cur, older }] (the file's copy is older, or another one under the same id and version) },
// or null if the file holds no components.
export function libImportPlan(o) {
  const list = fileComponents(o); if (!list) return null;
  const plan = { add: [], update: [], same: [], conflict: [] }, seen = new Set();
  for (const raw of list) {
    const inc = clean(raw); if (!inc || seen.has(inc.id)) continue; seen.add(inc.id);
    const cur = libGet(inc.id);
    if (!cur) { plan.add.push(inc); continue; }
    if (body(inc) === body(cur)) { plan.same.push(inc); continue; }
    const vi = inc.v || 1, vc = cur.v || 1;
    if (vi > vc) plan.update.push(inc); else plan.conflict.push({ inc, cur, older: vi < vc });
  }
  return plan;
}
// Carry out an import plan. A conflict keeps the copy here ('keep'), takes the file's ('replace') or adds
// the file's beside it under a new name ('both'). Returns { added, updated, copies (entries), skipped (same +
// kept), same (already here), kept (conflicts left as they are here), failed, moved: { id in the file → id of
// its copy here } (a line that came with the file links its copies to these) }.
export function libImportApply(plan, choice = 'keep') {
  const r = { added: [], updated: [], copies: [], skipped: plan.same.length, same: plan.same.length, kept: 0, failed: 0, moved: {} };
  for (const c of plan.same) libUseSrcs(c); // already here: its part files may not be
  const take = (c, to) => { const e = libSave({ ...c, def: { explode: null, positions: null, ...c.def } }, { keepVersion: true }); if (e) to.push(e); else r.failed++; };
  for (const c of plan.add) take(c, r.added);
  for (const c of plan.update) take(c, r.updated);
  for (const { inc } of plan.conflict) {
    if (choice === 'replace') take(inc, r.updated);
    else if (choice === 'both') {
      const taken = new Set(libList().map(x => x.name)); let n = `${inc.name} (imported)`, i = 2;
      while (taken.has(n)) n = `${inc.name} (imported ${i++})`;
      const { id, ...rest } = inc, k = r.copies.length; take({ ...rest, name: n }, r.copies);
      if (r.copies.length > k) r.moved[id] = r.copies[k].id;
    } else { r.skipped++; r.kept++; }
  }
  return r;
}
// Add the components of a library file (or a single component file): new ones and newer versions; an older
// or different copy of one already here is not put over it unless choice says so. Returns how many were
// added or updated, -1 if the file is not a library.
export function libImport(o, choice = 'keep') {
  const p = libImportPlan(o); if (!p) return -1;
  const r = libImportApply(p, choice);
  return r.added.length + r.updated.length + r.copies.length;
}
