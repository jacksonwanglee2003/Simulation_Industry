// A small key-value store on IndexedDB, for what is too big for localStorage (STEP text of part files).
// IndexedDB is asynchronous, so the app keeps what it needs in memory and writes here in the background.
// Every function resolves to null / false where the browser has no IndexedDB (or refuses it, as some
// private windows do), and the caller falls back to localStorage.
const DB = 'vsim3d', OS = 'kv';
let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise(res => {
    let idb = null; try { idb = globalThis.indexedDB || null; } catch (_) { idb = null; }
    if (!idb) return res(null);
    let rq; try { rq = idb.open(DB, 1); } catch (_) { return res(null); }
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore(OS); } catch (_) { } };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => res(null);
    rq.onblocked = () => res(null);
  });
  return dbP;
}
// Run fn(objectStore) in one transaction; resolves to what fn's last request gave once the transaction is done.
function tx(d, mode, fn) {
  return new Promise((res, rej) => {
    let t; try { t = d.transaction(OS, mode); } catch (e) { return rej(e); }
    let rq = null; try { rq = fn(t.objectStore(OS)); } catch (e) { try { t.abort(); } catch (_) { } return rej(e); }
    t.oncomplete = () => res(rq ? rq.result : undefined);
    t.onerror = () => rej(t.error || (rq && rq.error) || new Error('IndexedDB error'));
    t.onabort = () => rej(t.error || new Error('IndexedDB write aborted'));
  });
}
export const idb = {
  // whether this browser has a working IndexedDB
  async ok() { return !!(await db()); },
  // every [key, value] whose key starts with prefix, or null without IndexedDB (only that key range is read)
  async entries(prefix = '') {
    const d = await db(); if (!d) return null;
    let range; try { range = prefix && globalThis.IDBKeyRange ? globalThis.IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined; } catch (_) { range = undefined; }
    let kr = null;
    const vals = await tx(d, 'readonly', s => { kr = s.getAllKeys(range); return s.getAll(range); });
    const keys = kr && kr.result || [];
    const out = []; keys.forEach((k, i) => { if (String(k).startsWith(prefix)) out.push([String(k), vals[i]]); });
    return out;
  },
  // write several values and delete several keys in one transaction; rejects (QuotaExceededError …) if the browser refuses
  async write(puts = [], dels = []) {
    const d = await db(); if (!d) return false;
    if (!puts.length && !dels.length) return true;
    await tx(d, 'readwrite', s => { let r = null; for (const [k, v] of puts) r = s.put(v, k); for (const k of dels) r = s.delete(k); return r; });
    return true;
  },
};
