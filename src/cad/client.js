// The page's side of the CAD kernel. OpenCascade (about 21 MB) runs in a Web Worker that starts the
// first time a CAD screen needs it, so the production line opens as fast as before.
// The worker's script and the gzipped kernel binary sit in the page as text (#cad-worker, #occt-wasm);
// window.__cadWorker can supply another worker, which the jsdom tests use.
import { invalidate } from '../core/redraw.js';

let w = null, seq = 0, readyP = null;
const wait = new Map();

function spawn() {
  if (window.__cadWorker) return window.__cadWorker();
  const src = document.getElementById('cad-worker'), bin = document.getElementById('occt-wasm');
  if (!src || !bin || typeof Worker === 'undefined') throw new Error('The CAD kernel is not part of this build');
  const url = URL.createObjectURL(new Blob([src.textContent], { type: 'text/javascript' }));
  const wk = new Worker(url); wk.__b64 = bin.textContent.trim();
  return wk;
}
export function cadStart() {
  if (readyP) return readyP;
  readyP = new Promise((res, rej) => {
    try { w = spawn(); } catch (e) { readyP = null; rej(e); return; }
    w.onmessage = ({ data }) => {
      invalidate();
      if (data && 'ready' in data) { if (data.ready) res(); else { readyP = null; rej(new Error(data.error || 'CAD kernel failed to start')); } return; }
      const p = wait.get(data.id); if (!p) return;
      wait.delete(data.id); data.ok ? p.res(data.value) : p.rej(new Error(data.error));
      if (data.fatal) restart();
    };
    w.onerror = e => rej(new Error(e.message || 'CAD worker error'));
    w.postMessage({ init: w.__b64 || '' });
  });
  return readyP;
}
// The kernel ran out of memory: drop this worker, so the next operation starts a fresh one. Operations
// still waiting on the old worker fail with a message that says what happened.
function restart() {
  const old = w; w = null; readyP = null;
  try { old && old.terminate && old.terminate(); } catch { }
  for (const [id, p] of wait) { wait.delete(id); p.rej(new Error('The CAD kernel ran out of memory and was restarted')); }
}
// Run one kernel operation: cad('importStep', { text }) → Promise of its result.
export async function cad(op, args) {
  await cadStart();
  const id = ++seq;
  return new Promise((res, rej) => { wait.set(id, { res, rej }); w.postMessage({ id, op, args }); });
}
export const cadReady = () => !!readyP;
