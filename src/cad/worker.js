// Entry of the CAD Web Worker. The page sends { init: base64 of the gzipped OpenCascade binary } once,
// then { id, op, args } messages; the worker answers { id, ok, value } or { id, ok: false, error }.
// Heavy modeling runs here so the page stays responsive.
import { OcctKernel } from 'occt-wasm';
import createModule from 'occt-wasm/dist/occt-wasm.js';
import { meshTransfer } from './mesh.js';
import { makeOps } from './ops.js';

let ops = null, ready = null;
async function gunzip(b64) {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const s = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).arrayBuffer();
}
async function start(b64) {
  const wasm = await gunzip(b64);
  // OpenCascade prints STEP transfer statistics; keep them out of the console.
  const quiet = o => createModule({ ...o, print() {}, printErr() {} });
  const k = await OcctKernel.init({ createModule: quiet, wasm });
  ops = makeOps(k);
}
// Typed arrays inside an answer are moved, not copied.
function transfers(v, out = []) {
  if (!v || typeof v !== 'object') return out;
  if (v.pos && v.idx && v.groups) { out.push(...meshTransfer(v)); return out; }
  for (const x of Array.isArray(v) ? v : Object.values(v)) transfers(x, out);
  return out;
}
self.onmessage = async ({ data }) => {
  if (data && data.init) { ready = start(data.init); ready.then(() => self.postMessage({ ready: 1 }), e => self.postMessage({ ready: 0, error: String(e && e.message || e) })); return; }
  const { id, op, args } = data || {};
  try {
    await ready;
    if (!ops || !ops[op]) throw new Error(`unknown CAD operation ${op}`);
    const value = ops[op](args || {});
    const st = value && value.status ? Object.values(value.status).map(s => s && s.err).filter(Boolean) : [];
    self.postMessage({ id, ok: true, value, fatal: st.some(isFatal) ? 1 : 0 }, transfers(value));
  } catch (e) { const error = String(e && e.message || e); self.postMessage({ id, ok: false, error, fatal: isFatal(error) ? 1 : 0 }); }
};
// Errors after which the WebAssembly kernel is no longer usable (its memory ran out or was corrupted):
// the page then starts a fresh worker for the next operation.
function isFatal(m) { return /out of memory|memory could not grow|table index is out of bounds|memory access out of bounds|unreachable/i.test(String(m)); }
