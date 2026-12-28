// The built page in jsdom without the CAD kernel, for tests of the public API (window.sim) and the Help panel:
// a stand-in renderer whose canvas gives a picture (toDataURL), optional MediaRecorder stand-ins, the
// ok() helper, key presses and the page's errors. Tests that need the kernel use asm-harness.mjs.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';

// setup(w): optional, runs in beforeParse after the stand-ins (e.g. a window.claude stand-in).
export async function simPage({ storage = null, record = false, theme = null, setup = null } = {}) {
  const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
  const errs = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
  const saved = [], copied = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
    beforeParse(w) {
      const c = w.document.createElement('canvas');
      c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
      c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
      c.toDataURL = t => `data:${t || 'image/png'};base64,` + 'A'.repeat(300);
      w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize(a, b) { c.width = a; c.height = b; }, render() { w.__renders = (w.__renders || 0) + 1; }, shadowMap: {} };
      w.CSS = { escape: s => s };
      w.matchMedia = () => ({ matches: false, addEventListener() { } });
      w.URL.createObjectURL = b => { saved.push(b); return 'blob:test/' + saved.length; };
      w.URL.revokeObjectURL = () => { };
      Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: t => { copied.push(t); return Promise.resolve(); } } });
      if (theme) w.localStorage.setItem('sim3d.theme', theme);
      if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      if (record) {
        class MR {
          static isTypeSupported(t) { return /webm/.test(t); }
          constructor(stream, opt) { this.mimeType = opt.mimeType || 'video/webm'; this.state = 'inactive'; }
          start() { this.state = 'recording'; this.iv = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(100)], { type: this.mimeType }) }), 20); }
          stop() { clearInterval(this.iv); this.state = 'inactive'; setTimeout(() => { this.onstop && this.onstop(); }, 5); }
        }
        w.MediaRecorder = MR;
        w.HTMLCanvasElement.prototype.captureStream = () => ({ getTracks: () => [{ stop() { } }] });
      }
      if (setup) setup(w);
    },
  });
  const w = dom.window, d = w.document;
  for (let i = 0; i < 100 && !w.sim; i++) await new Promise(r => setTimeout(r, 30));
  const P = { w, d, sim: w.sim, A: w.__app, S: w.__app.S, errs, saved, copied };
  P.ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
  P.sleep = ms => new Promise(r => setTimeout(r, ms));
  P.key = (k, o = {}) => (o.target || d).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  // the SimError a call throws (sync or async), or null
  P.err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
  P.end = () => { P.ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | ')); w.close(); process.exit(); };
  return P;
}
