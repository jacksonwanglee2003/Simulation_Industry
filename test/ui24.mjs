// Assembly workflows that went wrong, on the real OpenCascade kernel, each checked against what SolidWorks does:
// a mate whose first selection is already mated moves the other part, an over defining mate leaves the older
// mates holding and is the one marked red, the tree marks follow the degrees of freedom, Fix holds a part where
// it is, an edited mate keeps its place, faces facing the same way are mated flush, a half turn keeps the
// other mates, Angle from parallel faces, Limit Distance doesn't flip the part, dragging a part brings the
// parts mated to it, and all of it is the same after save and open.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import { cadWorkerFactory } from './lib/cad-worker.mjs';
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
    // downloads: keep what the page saves
    w.URL.createObjectURL = b => { saved.push(b); return 'blob:test/' + saved.length; };
    w.URL.revokeObjectURL = () => { };
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(30); } return false; };
const A = w.__app, S = A.S, K = A.sketch, P = A.part, W = A.world;
const cv = d.querySelector('#stage canvas');
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const meshOf = id => { const r = W.rt.get(id); return r && r.own.find(m => m.userData.cad); };
const built = () => S.doc.items.every(i => meshOf(i.id));
const wpos = id => { const r = W.rt.get(id); r.g.updateMatrixWorld(true); const e = r.g.matrixWorld.elements; return [e[12], e[13], e[14]].map(x => Math.round(x * 1000) / 1000); };
function faceHit(id, test) {
  const m = meshOf(id), c = m.userData.cad;
  for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (test(f)) return { object: m, faceIndex: c.groups[g] / 3, face: { normal: new A.camera.position.constructor(0, 0, 1) }, point: m.localToWorld(new A.camera.position.constructor(...f.p)) }; }
  return null;
}
const pickOn = (id, test) => A.featFromHit(W, faceHit(id, test));
const PL = (id, nx, ny, nz) => pickOn(id, f => f.k === 'plane' && f.n[0] * nx + f.n[1] * ny + f.n[2] * nz > 0.99);
const AX = id => pickOn(id, f => f.k === 'axis');
const part = (name, sk, dd) => ({ kind: 'part', name, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: dd }] });
const rect = (x0, y0, x1, y1) => { const s = K.newSketch(); K.addRect(s, [x0, y0], [x1, y1]); return s; };
const circ = r => { const s = K.newSketch(); K.addCircle(s, [0, 0], r); return s; };
const plateSk = () => { const s = rect(0, 0, 100, 60); K.addCircle(s, [50, 30], 10); return s; };
async function ins(src) { const n = S.doc.items.length; const r = await A.asm.insertSrc(src); await until(() => built()); return r[0]; }
const mate = (a, b, t, o = {}) => { A.openMate(); A.mateClick(a); A.mateClick(b); if (t) { A.M_setType(t); } Object.assign(S.mate.v, o.v || {}); if (o.s) S.mate.s = o.s; A.matePreview(); const res = S.mate.res; A.mateOK(); A.mateCancel(); return res; };
const log = (...a) => console.log('·', ...a);
const toastT = () => d.getElementById('toast').textContent;
const res = () => Object.entries(S.mres).map(([k, v]) => k + ':' + (v.ok ? 'ok' : v.why + ' ' + v.mm.toFixed(2) + 'mm ' + v.deg.toFixed(2) + '°')).join(' | ');
const dofs = () => S.doc.items.map(i => i.name + '=' + (S.dof[i.id] ? S.dof[i.id].n : '?')).join(' ');


const V = A.camera.position.constructor;
const btn = sel => d.querySelector(sel);
async function file(n) { await until(() => saved.length >= n); return saved[n - 1]; }
const scr3 = p => { A.camera.updateMatrixWorld(); const v = A.camera.position.clone().set(...p).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; };
const pe2 = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
async function dragFrom(p, dx, dy) { const [x, y] = scr3(p); cv.dispatchEvent(pe2('pointerdown', x, y)); for (let k = 1; k <= 5; k++) { cv.dispatchEvent(pe2('pointermove', x + dx * k / 5, y + dy * k / 5)); await sleep(5); } cv.dispatchEvent(pe2('pointerup', x + dx, y + dy, { buttons: 0 })); }
const allOk = () => Object.values(S.mres).every(r => r.ok);
const nz = (n, k) => { const m = meshOf(n); m.updateWorldMatrix(true, false); return new V(...k).transformDirection(m.matrixWorld); };
const tree = () => [...d.querySelectorAll('#pane .tr')].map(e => e.textContent).join(' / ');
const markOf = name => { const r = [...d.querySelectorAll('#pane .tr')].find(e => e.querySelector('b')?.textContent === name); return r && r.querySelector('[data-def]').dataset.def; };

d.getElementById('bAsm').click();
const base = await ins(part('Base', plateSk(), 20));
const L1 = await ins(part('Block', rect(0, 0, 40, 30), 20));
const L2 = await ins(part('Block2', rect(0, 0, 40, 30), 20));
ok(base.fixed && !L1.fixed && !L2.fixed, 'the first part inserted is fixed, the others float');

// ---- a chain: the second mate picks the mated block first, so the new block has to come to it
let r = mate(PL(L1.id, 0, 0, -1), PL(base.id, 0, 0, 1));
ok(r && r.ok && near(wpos(L1.id)[2], 20), 'Block sits on the top of Base (z 20)');
r = mate(PL(L1.id, 0, 0, 1), PL(L2.id, 0, 0, -1));
ok(r && r.ok && allOk(), 'a mate from Block\'s top to Block2\'s bottom holds, and Block stays on Base');
ok(near(wpos(L1.id)[2], 20) && near(wpos(L2.id)[2], 40), 'Block2 moved onto Block (z 40); Block did not leave Base ' + wpos(L1.id) + ' / ' + wpos(L2.id));

// ---- faces facing the same way are mated flush (Aligned), as SolidWorks picks the least turn
A.openMate(); A.mateClick(PL(L1.id, -1, 0, 0)); A.mateClick(PL(base.id, -1, 0, 0));
ok(S.mate.t === 'coin' && S.mate.s === 1, 'Coincident between two left faces starts Aligned');
A.matePreview(); ok(S.mate.res && S.mate.res.ok, 'and holds without turning the block over'); A.mateOK(); A.mateCancel();
ok(near(wpos(L1.id)[0], 0) && near(nz(L1.id, [1, 0, 0]).x, 1), 'Block\'s left face is flush with Base\'s left face, not turned round');
r = mate(PL(L1.id, 0, -1, 0), PL(base.id, 0, -1, 0));
ok(r && r.ok && allOk() && S.dof[L1.id].n === 0, 'a third mate fully defines Block');

// ---- tree marks follow the degrees of freedom of each part, whichever side it was picked on
S.tab = 'tree'; A.select(null);
ok(markOf('Base') === 'fixed' && markOf('Block') === 'full' && markOf('Block 2') === 'under', 'tree marks: Base (f), Block (f) fully defined, Block 2 (-) ' + tree());

// ---- an over defining mate: the older mates keep holding, the new one is the red one
const kept = wpos(L1.id);
r = mate(PL(L1.id, 0, 0, -1), PL(base.id, 0, 0, 1), 'dist', { v: { dist: 5 } });
const ids = S.doc.mates.map(m => m.id), last = ids[ids.length - 1];
ok(r && !r.ok && r.over, 'Distance 5 over the coincident face is reported as over defining');
ok(ids.slice(0, -1).every(id => S.mres[id].ok) && !S.mres[last].ok, 'every older mate still holds and only the new one is red');
ok(kept.every((v, i) => near(v, wpos(L1.id)[i])), 'Block did not move');
ok(/over defines/.test(toastT()), 'the message says the mate over defines the assembly: ' + toastT());
S.tab = 'tree'; A.select(null); ok(markOf('Block') === 'over', 'Block is marked (+) over defined in the tree');
A.undo(); ok(allOk() && S.doc.mates.length === 4, 'Undo takes the over defining mate back');

// ---- an edited mate keeps its place in the list
const first = S.doc.mates[0].id;
A.openMate(null, first); A.matePreview(); A.mateOK(); A.mateCancel();
ok(S.doc.mates[0].id === first, 'editing the first mate leaves it first');

// ---- Fix holds a part where it is, without mounting it on the part below
A.select(L2.id);
const m2 = S.doc.mates.find(m => m.a.id === L2.id || m.b.id === L2.id);
A.delMate(m2.id);
for (const [k, v] of [['pos.0', '10'], ['pos.1', '10'], ['pos.2', '25']]) { const e = d.createElement('input'); e.value = v; e.dataset.k = k; A.applyField(e); }
ok(near(wpos(L2.id)[0], 10) && near(wpos(L2.id)[2], 25), 'Block2 stands just over Base ' + wpos(L2.id));
A.setFixed(S.doc.items.find(i => i.id === L2.id), true);
const l2 = S.doc.items.find(i => i.id === L2.id);
ok(l2.fixed && !l2.parent, 'Fix on Block2 standing over Base keeps it a top level part, as in SolidWorks');
A.setFixed(l2, false); ok(!l2.fixed && !l2.parent, 'Float frees it again');

// ---- a half turn (Anti-Aligned side faces) turns the block about the face it sits on
const R = await ins(part('R', rect(0, 0, 40, 30), 20));
r = mate(PL(R.id, 0, 0, -1), PL(base.id, 0, 0, 1));
r = mate(PL(R.id, -1, 0, 0), PL(base.id, -1, 0, 0), 'coin', { s: -1 });
ok(r && r.ok && allOk(), 'Coincident Anti-Aligned between the two left faces holds with the bottom still on Base');
ok(near(nz(R.id, [0, 0, 1]).z, 1) && near(nz(R.id, [1, 0, 0]).x, -1), 'R turned end for end about the vertical, not over');
A.undo();

// ---- Angle from two parallel faces turns about the face the block sits on
r = mate(PL(R.id, 0, -1, 0), PL(base.id, 0, -1, 0), 'angle', { v: { angle: 30 } });
ok(r && r.ok && allOk() && near(nz(R.id, [0, 0, 1]).z, 1), 'Angle 30° between parallel front faces holds and R stays on Base');
ok(S.dof[R.id].n === 2, 'R is left with its two slides');
A.undo();

// ---- Limit Distance between faces facing the same way doesn't turn the part round
r = mate(PL(R.id, -1, 0, 0), PL(base.id, -1, 0, 0), 'limdist');
ok(r && r.ok && near(nz(R.id, [1, 0, 0]).x, 1), 'Limit Distance keeps R facing the way it was');
A.undo();

// ---- dragging a part brings the parts mated to it (the part picked first in their mate included)
const Pa = await ins(part('P', rect(0, 0, 40, 30), 20)), Q = await ins(part('Q', rect(0, 0, 40, 30), 20));
mate(PL(Pa.id, 0, 0, 1), PL(Q.id, 0, 0, -1)); mate(PL(Pa.id, -1, 0, 0), PL(Q.id, -1, 0, 0)); mate(PL(Pa.id, 0, -1, 0), PL(Q.id, 0, -1, 0));
ok(allOk() && S.dof[Q.id].n === 0 && S.dof[Q.id].moves === 6 && S.dof[Pa.id].n === 6, 'P and Q are mated face to face on all three sides: Q is held to P, and the pair still floats');
A.view('top'); A.select(null);
const p0 = wpos(Pa.id), q0 = wpos(Q.id);
await dragFrom([p0[0] + 20, p0[1] + 15, p0[2] + 20], 80, 0);
const p1 = wpos(Pa.id), q1 = wpos(Q.id);
ok(p1[0] - p0[0] > 50, 'dragging P (picked first in each mate) moves it ' + p0 + ' -> ' + p1);
ok(near(q1[0] - q0[0], p1[0] - p0[0], 1e-6) && near(q1[1], q0[1]) && allOk(), 'and Q comes along with it ' + q0 + ' -> ' + q1);
A.undo(); ok(near(wpos(Pa.id)[0], p0[0]) && near(wpos(Q.id)[0], q0[0]), 'Undo puts both back');

// ---- save and open again: same poses, same mates
const before = S.doc.items.map(i => wpos(i.id).join()).join(';'), nm = S.doc.mates.length;
const n0 = saved.length; btn('#bSave').click();
const asmText = await (await file(n0 + 1)).text();
btn('#bNew').click(); A.cadSrc.SRC.clear(); A.cadReg.MESH.clear();
const fo = btn('#fAsm'); Object.defineProperty(fo, 'files', { configurable: true, value: [{ name: 'x.asm.json', text: async () => asmText }] });
btn('#bOpen').click(); fo.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length === 6 && built()); await sleep(300);
ok(S.doc.mates.length === nm && allOk(), 'the saved assembly opens with all ' + nm + ' mates holding');
ok(S.doc.items.map(i => wpos(i.id).join()).join(';') === before, 'and every part where it was');

ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | '));
cw.stop(); w.close(); process.exit(0);
