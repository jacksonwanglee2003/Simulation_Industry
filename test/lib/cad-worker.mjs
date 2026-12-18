// Runs the CAD worker that the build inlines in the page inside a Node worker thread, so the jsdom tests
// drive the real OpenCascade kernel. Usage: in JSDOM's beforeParse, w.__cadWorker = cadWorkerFactory(html, w).
import { Worker } from 'worker_threads';

const between = (html, id) => {
  const a = html.indexOf(`id="${id}">`); if (a < 0) throw new Error(`no #${id} in the build`);
  const s = html.indexOf('>', a) + 1; return html.slice(s, html.indexOf('</script>', s));
};
// The worker sees a browser worker's globals: self, postMessage, onmessage, no Node process.
const PRE = `const { parentPort } = require('worker_threads');
globalThis.self = globalThis; globalThis.WorkerGlobalScope = function () {}; globalThis.location = { href: 'about:blank' };
self.postMessage = (m, t) => parentPort.postMessage(m, t);
parentPort.on('message', d => self.onmessage && self.onmessage({ data: d }));
Object.defineProperty(globalThis, 'process', { value: undefined, configurable: true, writable: true });
`;
export function cadWorkerFactory(html, win) {
  const code = PRE + between(html, 'cad-worker'), b64 = between(html, 'occt-wasm').trim();
  const all = [];
  const factory = () => {
    const t = new Worker(code, { eval: true });
    all.push(t);
    const wk = { __b64: b64, onmessage: null, onerror: null,
      postMessage(m) { t.postMessage(m); }, terminate() { t.terminate(); } };
    // Answers go back through the page's own setTimeout so jsdom sees them as page events.
    t.on('message', data => win.setTimeout(() => wk.onmessage && wk.onmessage({ data }), 0));
    t.on('error', e => wk.onerror && wk.onerror(e));
    return wk;
  };
  factory.stop = () => all.forEach(t => t.terminate());
  return factory;
}
