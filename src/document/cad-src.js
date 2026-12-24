// Part sources of assemblies: a part from the Part environment or a .part.json file (its features), or a
// STEP file (its text). Each is kept once under a key made from its content, in this browser too, and
// the CAD worker builds its bodies into meshes when a 'cad' item that names it is first drawn.
import { cad } from '../cad/client.js';
import { MESH, WANT, bodiesOf, srcKey } from '../cad/registry.js';
import { KEY, KEYASM, KEYDRAFT, KEYLIB, store } from '../core/storage.js';
import { S } from '../core/state.js';

export const KEYSRC = 'vsim3d-srcs';
export const SRC = new Map(Object.entries(store.get(KEYSRC) || {}).filter(([, s]) => s && (s.kind === 'part' || s.kind === 'step')));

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

// Keep only the sources something in this browser still uses: the open document, the line put aside,
// drafts and the library.
let warned = false;
export function saveSrcs() {
  const used = [S.doc, S.design && S.design.line, store.get(KEY), store.get(KEYDRAFT), store.get(KEYASM), store.get(KEYLIB)].map(x => x ? JSON.stringify(x) : '').join('\n');
  const keep = {};
  for (const [k, s] of SRC) if (used.includes(k) || fresh.has(k)) keep[k] = s;
  try { localStorage.setItem(KEYSRC, JSON.stringify(keep)); warned = false; }
  catch (e) { if (!warned) { warned = true; console.warn('Part sources could not be kept in this browser (storage full). Save the assembly to a file.'); } }
  return !warned;
}

// The bodies of a source, built by the CAD worker the first time (or the error it gave).
export async function loadSrc(key) {
  if (MESH.has(key) && bodiesOf(key)) return bodiesOf(key);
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
