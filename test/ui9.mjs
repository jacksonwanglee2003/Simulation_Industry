// The CAD kernel in the built page: the inlined worker starts on first use and answers with real
// OpenCascade results (a box's mesh and STEP text, and that STEP read back into bodies).
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import { cadWorkerFactory } from './lib/cad-worker.mjs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
let cw;
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
    w.__cadWorker = cw = cadWorkerFactory(html, w);
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
await new Promise(r => setTimeout(r, 300));
const A = w.__app;

ok(d.getElementById('cad-worker').textContent.length > 100000, 'the CAD worker is inlined in the page');
ok(d.getElementById('occt-wasm').textContent.length > 5e6, 'the gzipped OpenCascade binary is inlined in the page');
ok(!A.cadReady(), 'the kernel does not start with the production line');
const t0 = Date.now();
ok(await A.cad('ping') === 'pong', `the kernel starts on first use (${Date.now() - t0} ms)`);
const b = await A.cad('box', { x: 100, y: 50, z: 20 });
ok(Math.abs(b.volume - 100000) < 1e-6, 'a 100 × 50 × 20 box has a volume of 100000 mm³');
ok(b.mesh.faces.length === 6 && b.mesh.faces.every(f => f.k === 'plane'), 'its six faces are planes');
ok(b.mesh.groups.length === 18 && b.mesh.idx.length === 36, 'its mesh has 12 triangles in 6 face groups');
ok(b.mesh.edges.length === 12 && b.mesh.edges.every(e => e.k === 'line'), 'its twelve edges are lines');
const top = b.mesh.faces.find(f => f.n[2] > 0.9);
ok(top && Math.abs(top.p[2] - 20) < 1e-6 && Math.abs(top.a - 5000) < 1e-6, 'the top face sits at Z 20 with an area of 5000 mm²');
ok(/ISO-10303-21/.test(b.step), 'the box exports as STEP');
const r = await A.cad('importStep', { text: b.step });
ok(r.bodies.length === 1 && Math.abs(r.bodies[0].volume - 100000) < 1e-3, 'the STEP text reads back as one body of the same volume');
let bad = null; try { await A.cad('nope'); } catch (e) { bad = e; }
ok(bad && /unknown CAD operation/.test(bad.message), 'an unknown operation is refused with an error');
ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
cw.stop();
w.close();
