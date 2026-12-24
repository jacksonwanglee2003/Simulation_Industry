// The built page in jsdom with the real OpenCascade kernel, opened in the Assembly environment, and the
// helpers the Assembly tests share: insert parts, pick faces, axes and edges as the mouse would, make
// mates, drag with the mouse, read poses. Used by ui25 onwards.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import { cadWorkerFactory } from './cad-worker.mjs';

export async function asmHarness({ env = 'bAsm', storage = null, setup = null } = {}) {
  const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
  const errs = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
  let cw; const saved = [];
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
      w.URL.createObjectURL = b => { saved.push(b); return 'blob:test/' + saved.length; };
      w.URL.revokeObjectURL = () => { };
      // a reload: the browser storage of an earlier session; setup(w) can stub more (canvas, IndexedDB)
      if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      if (setup) setup(w);
    }
  });
  const w = dom.window, d = w.document;
  const H = { w, d, errs, saved };
  H.ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
  H.log = (...a) => console.log('·', ...a);
  H.sleep = ms => new Promise(r => setTimeout(r, ms));
  H.until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await H.sleep(30); } return false; };
  const A = H.A = w.__app, S = H.S = A.S, K = H.K = A.sketch, W = H.W = A.world;
  const V = H.V = A.camera.position.constructor;
  H.cv = d.querySelector('#stage canvas');
  H.near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
  H.meshOf = id => { const r = W.rt.get(id); return r && r.own.find(m => m.userData.cad); };
  H.built = () => S.doc.items.every(i => H.meshOf(i.id));
  H.it = name => S.doc.items.find(i => i.name === name);
  H.wpos = id => { const r = W.rt.get(id); r.g.updateMatrixWorld(true); const e = r.g.matrixWorld.elements; return [e[12], e[13], e[14]].map(x => Math.round(x * 1000) / 1000); };
  H.dir = (id, k) => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); return new V(...k).transformDirection(m.matrixWorld); };
  H.pt = (id, p) => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); return m.localToWorld(new V(...p)); };
  H.faceHit = (id, test) => {
    const m = H.meshOf(id), c = m.userData.cad;
    for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (test(f)) return { object: m, faceIndex: c.groups[g] / 3, face: { normal: new V(0, 0, 1) }, point: m.localToWorld(new V(...f.p)) }; }
    return null;
  };
  H.pickOn = (id, test) => { const h = H.faceHit(id, test); return h && A.featFromHit(W, h); };
  // planar face with outward normal (nx, ny, nz) in the part's own coordinates; with at, the one whose point is nearest at
  H.PL = (id, nx, ny, nz, at) => {
    if (!at) return H.pickOn(id, f => f.k === 'plane' && f.n[0] * nx + f.n[1] * ny + f.n[2] * nz > 0.99);
    const c = H.meshOf(id).userData.cad; let best = null, bd = Infinity;
    for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (f.k !== 'plane' || f.n[0] * nx + f.n[1] * ny + f.n[2] * nz < 0.99) continue; const dd = Math.hypot(f.p[0] - at[0], f.p[1] - at[1], f.p[2] - at[2]) ; if (dd < bd) { bd = dd; best = f; } }
    return best && H.pickOn(id, f => f === best);
  };
  H.AX = (id, test = () => true) => H.pickOn(id, f => f.k === 'axis' && test(f));
  // a straight or circular edge, as the mouse picks it near an edge
  H.EDGE = (id, test) => {
    const m = H.meshOf(id), c = m.userData.cad, r = W.rt.get(id);
    for (let ei = 0; ei < c.edges.length; ei++) if (test(c.edges[ei])) {
      const e = c.edges[ei];
      if (e.k === 'circle') return { id, mi: r.own.indexOf(m), k: 'axis', p: e.c.slice(), n: e.n.slice(), edge: ei, ek: 'circle' };
      if (e.k === 'line') { const dd = [0, 1, 2].map(k => e.b[k] - e.a[k]), l = Math.hypot(...dd); return { id, mi: r.own.indexOf(m), k: 'axis', p: e.a.slice(), n: dd.map(x => x / l), edge: ei, ek: 'line' }; }
    }
    return null;
  };
  H.part = (name, sk, dd, extra = []) => ({ kind: 'part', name, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: dd }, ...extra] });
  H.rect = (x0, y0, x1, y1) => { const s = K.newSketch(); K.addRect(s, [x0, y0], [x1, y1]); return s; };
  H.circ = (r, c = [0, 0]) => { const s = K.newSketch(); K.addCircle(s, c, r); return s; };
  H.plateSk = () => { const s = H.rect(0, 0, 100, 60); K.addCircle(s, [50, 30], 10); return s; };
  H.ins = async src => { const r = await A.asm.insertSrc(src); await H.until(() => H.built()); return r[0]; };
  // a mate made the way the PropertyManager makes it: pick, (type), values, OK. Returns the preview's result.
  H.mate = (feats, t, o = {}) => {
    A.openMate();
    if (t && (o.adv || ['sym', 'width', 'coupler', 'limdist', 'limang', 'profile'].includes(t))) A.M_setType(t);
    for (const f of feats) A.mateClick(f);
    if (t && S.mate.t !== t) A.M_setType(t);
    Object.assign(S.mate.v, o.v || {}); if (o.s) S.mate.s = o.s;
    A.matePreview(); const r = S.mate.res; A.mateOK(); A.mateCancel(); return r;
  };
  H.toastT = () => d.getElementById('toast').textContent;
  H.allOk = () => Object.values(S.mres).every(r => r.ok);
  H.res = () => Object.entries(S.mres).map(([k, v]) => k + ':' + (v.ok ? 'ok' : v.why + ' ' + v.mm.toFixed(2) + 'mm ' + v.deg.toFixed(2) + '°')).join(' | ');
  H.dofs = () => S.doc.items.map(i => i.name + '=' + (S.dof[i.id] ? S.dof[i.id].n : '?')).join(' ');
  H.btn = sel => d.querySelector(sel);
  H.file = async n => { await H.until(() => saved.length >= n); return saved[n - 1]; };
  H.scr3 = p => { A.camera.updateMatrixWorld(); const v = A.camera.position.clone().set(...p).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; };
  H.pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
  H.drag = async (p, dx, dy) => { const [x, y] = H.scr3(p); H.cv.dispatchEvent(H.pe('pointerdown', x, y)); for (let k = 1; k <= 5; k++) { H.cv.dispatchEvent(H.pe('pointermove', x + dx * k / 5, y + dy * k / 5)); await H.sleep(5); } H.cv.dispatchEvent(H.pe('pointerup', x + dx, y + dy, { buttons: 0 })); };
  H.key = (k, o = {}) => d.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  H.field = (k, v) => { const e = d.createElement('input'); e.value = v; e.dataset.k = k; A.applyField(e); };
  H.tree = () => { const t = S.tab; S.tab = 'tree'; A.select(null); const s = [...d.querySelectorAll('#pane .tr')].map(e => e.textContent).join(' / '); S.tab = t; return s; };
  H.markOf = name => { S.tab = 'tree'; A.select(null); const r = [...d.querySelectorAll('#pane .tr')].find(e => e.querySelector('b')?.textContent === name); return r && r.querySelector('[data-def]').dataset.def; };
  H.saveOpen = async () => {
    const n0 = saved.length; H.btn('#bSave').click();
    const text = await (await H.file(n0 + 1)).text(), n = S.doc.items.length;
    H.btn('#bNew').click(); A.cadSrc.SRC.clear(); A.cadReg.MESH.clear();
    const fo = H.btn('#fAsm'); Object.defineProperty(fo, 'files', { configurable: true, value: [{ name: 'x.asm.json', text: async () => text }] });
    H.btn('#bOpen').click(); fo.dispatchEvent(new w.Event('change'));
    await H.until(() => S.doc.items.length === n && H.built()); await H.sleep(300);
    return text;
  };
  H.storage = () => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
  // end this page but not the test (a test that reloads opens another page after it)
  H.close = () => { H.ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | ')); cw.stop(); w.close(); };
  H.end = () => { H.ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | ')); cw.stop(); w.close(); process.exit(0); };
  if (env) d.getElementById(env).click();
  return H;
}
