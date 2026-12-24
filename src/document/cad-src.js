// Part sources of assemblies: a part from the Part environment or a .part.json file (its features), or a
// STEP file (its text). Each is kept once under a key made from its content, in this browser too, and
// the CAD worker builds its bodies into meshes when a 'cad' item that names it is first drawn.
// In this browser they are kept in IndexedDB (a STEP file can be megabytes, more than localStorage holds),
// or in localStorage where there is no IndexedDB. SRC is the copy in memory that the app reads at once;
// writes go out in the background. Sources an older version kept in localStorage move to IndexedDB.
import { cad } from '../cad/client.js';
import { MESH, WANT, bodiesOf, srcKey } from '../cad/registry.js';
import { idb } from '../core/idb.js';
import { KEY, KEYASM, KEYDRAFT, store, storeFull } from '../core/storage.js';
import { S, redoS, undoS } from '../core/state.js';

export const KEYSRC = 'vsim3d-srcs';
const okSrc = s => s && (s.kind === 'part' || s.kind === 'step');
export const SRC = new Map(Object.entries(store.get(KEYSRC) || {}).filter(([, s]) => okSrc(s)));

// A source as it is kept: its kind, name, the file it came from and what it is made of. xcaf marks a STEP
// file read with its assembly structure (each part in its own coordinates, placed by the file).
export function cleanSrc(s) {
  const o = { kind: s.kind === 'step' ? 'step' : 'part', name: String(s.name || 'Part').slice(0, 80) };
  if (s.file) o.file = String(s.file).slice(0, 160);
  if (o.kind === 'step') { o.text = String(s.text || ''); if (s.xcaf) o.xcaf = 1; } else o.feats = Array.isArray(s.feats) ? JSON.parse(JSON.stringify(s.feats)) : [];
  return o;
}
const fresh = new Set(); // sources added in this session, kept until something that uses them is saved
export function addSrc(src) {
  const s = cleanSrc(src), key = srcKey(s);
  if (!SRC.has(key)) { SRC.set(key, s); fresh.add(key); saveSrcs(); }
  return key;
}
export const getSrc = key => SRC.get(key) || null;
// Sources named by some items (with the parts of designed components), for files and the library.
export function srcsOf(items, out = {}) {
  for (const i of items || []) {
    if (i.type === 'cad' && SRC.has(i.src)) out[i.src] = SRC.get(i.src);
    if (i.type === 'custom' && i.def) srcsOf(i.def.items, out);
  }
  return out;
}
// Sources that a file or a library entry carries, added under their own keys.
export function addSrcs(map) { let n = 0; for (const [k, s] of Object.entries(map || {})) if (s && !SRC.has(k)) { SRC.set(k, cleanSrc(s)); fresh.add(k); n++; } if (n) saveSrcs(); }

// Where sources are kept: 'wait' until IndexedDB answers, then 'idb' or 'local' (localStorage).
let mode = 'wait';
const kept = new Set(); // keys known to be written where they are kept
export const srcMode = () => mode;
// Whether a source is safely kept in this browser (so a library entry need not carry a second copy).
export const srcKept = key => kept.has(key);
// Whether the last write of the sources failed (the browser's storage is full): a source that is not kept
// then stays in memory only, until a write succeeds.
export const srcFull = () => failed;
// Others that keep documents naming sources (the library) tell which with srcUser({ text, ready }):
// text() gives their documents as text, ready a promise that resolves once they have read their own
// storage (no source is dropped before that).
const users = [];
export function srcUser(u) { users.push(u); }
const usedText = (more = []) => [S.doc, S.design && S.design.line, store.get(KEY), store.get(KEYDRAFT), store.get(KEYASM), ...more].map(x => x ? (typeof x === 'string' ? x : JSON.stringify(x)) : '')
  .concat(users.map(u => { try { return u.text() || ''; } catch (_) { return ''; } })).join('\n');
// Keep only the sources something in this browser still uses: the open document, the line put aside,
// drafts and the library, and those added in this session.
function keepNow() {
  const used = usedText();
  const keep = new Map();
  for (const [k, s] of SRC) if (used.includes(k) || fresh.has(k)) keep.set(k, s);
  return keep;
}
// Sources nothing uses any more, not even Undo (parts inserted and deleted again, files replaced):
// { keys, bytes }. cleanSrcs() lets them go, from memory and from where they are kept.
const sizeOf = s => s.text ? s.text.length : JSON.stringify(s.feats || []).length;
export function unusedSrcs() {
  const D = S.design, used = usedText([...undoS, ...redoS, ...(D ? [...(D.undo || []), ...(D.redo || [])] : [])]);
  const keys = [...SRC.keys()].filter(k => !used.includes(k));
  return { keys, bytes: keys.reduce((n, k) => n + sizeOf(SRC.get(k)), 0) };
}
export async function cleanSrcs() {
  await Promise.all(users.map(u => u.ready));
  const u = unusedSrcs();
  for (const k of u.keys) { SRC.delete(k); fresh.delete(k); MESH.delete(k); }
  await saveSrcs();
  return { n: u.keys.length, bytes: u.bytes };
}
let chain = Promise.resolve(), queued = false, failed = false;
const stashed = new Set(); // sources copied to localStorage when the page was closed before they were written
// Write the sources out (in the background, several calls in a row make one write). Resolves to true once
// they are kept, false if the browser refused them (storage full): onStoreFull hears that, under KEYSRC.
export function saveSrcs() {
  if (!queued) { queued = true; chain = chain.then(() => ready).then(flush, flush); }
  return chain;
}
// The promise of the last write, for whoever must know the sources are kept (Export, tests).
export const srcsSaved = () => chain;
async function flush() {
  await Promise.all(users.map(u => u.ready)); // the library has read its entries: their sources stay
  queued = false;
  const keep = keepNow();
  try {
    if (mode === 'idb') {
      const puts = [...keep].filter(([k]) => !kept.has(k)).map(([k, s]) => ['src:' + k, s]);
      const dels = [...kept].filter(k => !keep.has(k));
      await idb.write(puts, dels.map(k => 'src:' + k));
      for (const [k] of puts) kept.add(k.slice(4)); for (const k of dels) kept.delete(k);
      // moved to IndexedDB (a copy the page put aside when it was closed or hidden keeps what is still on its way)
      for (const k of [...stashed]) if (kept.has(k) || !SRC.has(k)) stashed.delete(k);
      if (!stashed.size) { if (localStorage.getItem(KEYSRC) != null) localStorage.removeItem(KEYSRC); }
      else { try { localStorage.setItem(KEYSRC, JSON.stringify(Object.fromEntries([...stashed].map(k => [k, SRC.get(k)])))); } catch (_) { } }
    } else {
      localStorage.setItem(KEYSRC, JSON.stringify(Object.fromEntries(keep)));
      kept.clear(); for (const k of keep.keys()) kept.add(k); stashed.clear();
    }
    failed = false; return true;
  } catch (e) {
    // nothing is lost yet: the sources stay in memory for this session, and the page says how to keep them
    if (!failed) { failed = true; storeFull(KEYSRC, e); }
    return false;
  }
}
// The sources IndexedDB holds, added to those read from localStorage; then a first write moves the
// localStorage ones over.
const ready = (async () => {
  let rows = null;
  try { rows = await idb.entries('src:'); } catch (_) { rows = null; }
  if (rows) {
    mode = 'idb';
    for (const [k, s] of rows) { const key = k.slice(4); if (okSrc(s)) { if (!SRC.has(key)) SRC.set(key, s); kept.add(key); } }
  } else { mode = 'local'; for (const k of SRC.keys()) kept.add(k); }
})();
export const srcReady = () => ready;
// The page is closed or hidden while sources are still on their way to IndexedDB (or were refused): copy
// the ones something uses that are not kept yet to localStorage, which is written at once. The next start
// reads them back and moves them to IndexedDB; once the write lands, the copy goes. max: how many characters
// at most (a hidden page may come back: a big STEP file there would crowd out what else localStorage
// keeps). Answers the keys that are kept in that copy.
export const STASH_HIDDEN = 2e6;
export function srcStash(max = Infinity) {
  let want; try { want = [...keepNow().keys()].filter(k => !kept.has(k) && !stashed.has(k)); } catch (_) { return stashed; }
  if (!want.length) return stashed;
  let cur = {}; try { cur = JSON.parse(localStorage.getItem(KEYSRC) || '{}') || {}; } catch (_) { cur = {}; }
  let room = max - JSON.stringify(cur).length;
  const add = want.sort((a, b) => sizeOf(SRC.get(a)) - sizeOf(SRC.get(b))).filter(k => { const n = sizeOf(SRC.get(k)) + 200; if (n > room) return false; room -= n; return true; });
  if (!add.length) return stashed;
  try { localStorage.setItem(KEYSRC, JSON.stringify({ ...cur, ...Object.fromEntries(add.map(k => [k, SRC.get(k)])) })); for (const k of add) stashed.add(k); }
  catch (_) { // more than localStorage holds at once: as many as fit, smallest first
    for (const k of add) { try { cur[k] = SRC.get(k); localStorage.setItem(KEYSRC, JSON.stringify(cur)); stashed.add(k); } catch (_) { delete cur[k]; } }
  }
  return stashed;
}
try {
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => srcStash());
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') srcStash(STASH_HIDDEN); });
} catch (_) { }
// How much is kept, for the library's storage line: { mode, n, bytes }.
export function srcStats() {
  let bytes = 0; for (const s of SRC.values()) bytes += sizeOf(s);
  return { mode, n: SRC.size, bytes };
}
saveSrcs();

// The bodies of a source, built by the CAD worker the first time (or the error it gave).
export async function loadSrc(key) {
  if (MESH.has(key) && bodiesOf(key)) return bodiesOf(key);
  if (!SRC.has(key) && mode === 'wait') await ready; // it may be in IndexedDB, which answers a moment after the page opens
  const src = SRC.get(key);
  if (!src) { MESH.set(key, { err: 'The file this part came from is not in this browser. Open the assembly file again.' }); return null; }
  try { const r = await cad('srcBodies', { src }); MESH.set(key, { bodies: r.bodies, ...(r.inst ? { inst: r.inst } : {}) }); return r.bodies; }
  catch (e) { MESH.set(key, { err: String(e && e.message || e) }); return null; }
}
// Build the sources that drawn items asked for, then call done() so they are drawn again.
let busy = null;
export function kickMeshes(done) {
  if (busy || !WANT.size) return busy;
  const keys = [...WANT]; WANT.clear();
  busy = Promise.all(keys.map(loadSrc)).then(() => { busy = null; if (done) done(); return kickMeshes(done); });
  return busy;
}
export const meshesBusy = () => busy;
