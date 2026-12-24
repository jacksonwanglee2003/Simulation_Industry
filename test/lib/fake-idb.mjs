// A tiny in-memory IndexedDB for the jsdom tests (jsdom has none): open, one object store, put, delete,
// getAll, getAllKeys, transactions that complete or abort a moment later. data (a Map) is the browser's
// disk: pass the same Map to the next page to reload. limit (characters of JSON) makes writes past it
// fail with QuotaExceededError, as a full disk does. delay (ms, default 1, or a function
// giving it): how long a transaction takes, as a slow disk writing a big STEP file does.
export function fakeIDB(w, { data = new Map(), limit = Infinity, log = [], delay = 1 } = {}) {
  const size = () => { let n = 0; for (const v of data.values()) n += JSON.stringify(v).length; return n; };
  const later = fn => w.setTimeout(fn, typeof delay === 'function' ? delay() : delay);
  const req = () => ({ result: undefined, error: null, onsuccess: null, onerror: null });
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() { },
    transaction(name, mode) {
      const t = { oncomplete: null, onerror: null, onabort: null, error: null }, ops = [];
      const st = {
        put(v, k) { if (mode !== 'readwrite') throw new Error('ReadOnlyError'); const r = req(); ops.push(() => { data.set(String(k), JSON.parse(JSON.stringify(v))); r.result = k; }); return r; },
        delete(k) { if (mode !== 'readwrite') throw new Error('ReadOnlyError'); const r = req(); ops.push(() => { data.delete(String(k)); }); return r; },
        getAll() { const r = req(); ops.push(() => { r.result = [...data.keys()].sort().map(k => JSON.parse(JSON.stringify(data.get(k)))); }); return r; },
        getAllKeys() { const r = req(); ops.push(() => { r.result = [...data.keys()].sort(); }); return r; },
      };
      t.objectStore = () => st;
      t.abort = () => { ops.length = 0; };
      later(() => {
        const before = new Map(data);
        for (const op of ops) op();
        if (mode === 'readwrite') log.push(ops.length);
        if (size() > limit) {
          data.clear(); for (const [k, v] of before) data.set(k, v);
          t.error = new w.DOMException('The quota has been exceeded.', 'QuotaExceededError');
          if (t.onerror) t.onerror(); if (t.onabort) t.onabort(); return;
        }
        if (t.oncomplete) t.oncomplete();
      });
      return t;
    },
  };
  return {
    data, log,
    open() {
      const r = { result: db, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      later(() => { if (!data.__made) { data.__made = true; r.onupgradeneeded && r.onupgradeneeded(); } r.onsuccess && r.onsuccess(); });
      return r;
    },
  };
}
// localStorage that holds at most limit characters, as a browser's 5 MB quota does. Returns { limit }, which
// a test can change.
export function smallStorage(w, limit) {
  const S = w.Storage.prototype, set = S.setItem, o = { limit };
  S.setItem = function (k, v) {
    let n = 0; for (let i = 0; i < this.length; i++) { const kk = this.key(i); if (kk !== k) n += kk.length + this.getItem(kk).length; }
    if (n + k.length + String(v).length > o.limit) throw new w.DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return set.call(this, k, v);
  };
  return o;
}
