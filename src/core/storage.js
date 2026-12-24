// localStorage wrapper. KEY holds the current design, KEYSET the view settings, KEYDRAFT the component
// open in the Component Designer, KEYLIB the components saved to the library in this browser and KEYPART
// the part open in the Part environment and KEYASM the assembly open in the Assembly environment.
// localStorage holds about 5 MB per site. set() answers whether the value was kept; when the browser
// refuses it (storage full), every function given to onStoreFull() hears which key it was, so the page
// can say so instead of losing work without a word. Part files, which can be megabytes of STEP text, are
// kept in IndexedDB instead (core/idb.js, document/cad-src.js).
const full = [];
export const onStoreFull = fn => { full.push(fn); };
export function storeFull(key, e) { for (const fn of full) try { fn(key, e); } catch (_) { } }
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } },
  set(k, v) {
    try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { storeFull(k, e); return false; }
  },
};
export const KEY = 'vsim3d-doc', KEYSET = 'vsim3d-set', KEYDRAFT = 'vsim3d-draft', KEYLIB = 'vsim3d-lib', KEYPART = 'vsim3d-part', KEYASM = 'vsim3d-asm';
