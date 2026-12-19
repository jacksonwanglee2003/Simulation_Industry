// Model edges, on the real OpenCascade kernel in the built page: in a sketch the pointer snaps to the
// body's corners, edge midpoints, hole centers and edges in the sketch plane, and the edge it snaps to
// lights up; Convert Entities projects an edge or a whole face into the sketch as fixed (black) geometry,
// straight from a face picked before Sketch, or with the tool; arcs and circles stay arcs and circles, an
// edge seen end-on is left out and a circle seen edge-on becomes one line; a Fix on a circle or an arc
// holds it fully; while a sketch is edited the body is darker and the other sketches faint; and in an
// assembly a mate can pick a straight or circular edge of a part as an axis.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import { cadWorkerFactory } from './lib/cad-worker.mjs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [], toasts = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
let cw;
const saved = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
    w.localStorage.setItem('sim3d.theme', 'light'); // the colours checked below are the light theme's
    const c = w.document.createElement('canvas');
    c.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 });
    c.setPointerCapture = () => { }; c.releasePointerCapture = () => { }; c.hasPointerCapture = () => false;
    w.__testRenderer = { domElement: c, setPixelRatio() { }, setSize() { }, render() { }, shadowMap: {} };
    w.CSS = { escape: s => s };
    w.matchMedia = () => ({ matches: false, addEventListener() { } });
    w.__cadWorker = cw = cadWorkerFactory(html, w);
    w.URL.createObjectURL = b => { saved.push(b); return 'blob:test/' + saved.length; }; w.URL.revokeObjectURL = () => { };
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(30); } return false; };
await sleep(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part, F = A.partFeat, SM = A.sketchModel, V = A.camera.position.constructor;
new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const scr3 = p => { A.camera.updateMatrixWorld(); const v = new V(...p).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; };
const move = async (p, dx = 0, dy = 0) => { const [x, y] = scr3(p); await sleep(45); cv.dispatchEvent(pe('pointermove', x + dx, y + dy, { buttons: 0 })); };
const click = async (p, dx = 0, dy = 0) => { const [x, y] = scr3(p); await sleep(45); cv.dispatchEvent(pe('pointermove', x + dx, y + dy, { buttons: 0 })); cv.dispatchEvent(pe('pointerdown', x + dx, y + dy)); cv.dispatchEvent(pe('pointerup', x + dx, y + dy, { buttons: 0 })); };
const near2 = (a, b, e = 0.01) => Math.abs(a[0] - b[0]) <= e && Math.abs(a[1] - b[1]) <= e;
const box = (name, s, h) => JSON.stringify({ app: 'vsim3d', kind: 'part', v: 1, name, n: 2, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk: s }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: h }] });

d.getElementById('bPart').click(); await P.sketchSolver(); await sleep(50);
// a 40 x 40 x 20 block with a hole of radius 5 through it
const s0 = K.newSketch(); K.addRect(s0, [0, 0], [40, 40]); K.addCircle(s0, [20, 20], 5);
F.openPartFile('b.part.json', box('Block', s0, 20));
await until(() => S.pe.full && S.pe.full.mesh && !S.pe.busy, 60000);
const m = S.pe.full.mesh, top = m.faces.findIndex(f => f.k === 'plane' && f.n[2] > 0.9);
ok(top >= 0 && SM.faceEdges(m, top).map(i => m.edges[i].k).sort().join() === 'circle,line,line,line,line', 'the top face is bounded by four straight edges and the hole\'s rim');

// ---- Convert Entities with the top face picked first: a sketch on the face, with its edges in it
F.selectOnBody({ kind: 'face', i: top, info: m.faces[top], point: [10, 10, 20] });
toasts.length = 0;
d.querySelector('[data-sk="convert"]').click();
await until(() => P.editing() && P.editing().sk.ents.length, 10000); await sleep(50);
let f = P.editing();
ok(f && f.plane.o && f.plane.o[2] === 20, 'Convert Entities with a face picked starts a sketch on that face');
ok(f.sk.ents.map(e => e.t).sort().join() === 'circle,line,line,line,line' && f.sk.cons.every(k => k.t === 'fix') && f.sk.cons.length === 5, 'its four edges and the hole\'s rim come in as lines and a circle, each fixed');
ok(S.pe.st.state === 'full' && Object.values(S.pe.es).every(v => v === 'full'), 'the converted geometry is fully defined, so it is drawn black (state ' + S.pe.st.state + ')');
const C = f.sk.ents.find(e => e.t === 'circle');
ok(near2(C.c, [20, 20]) && Math.abs(C.r - 5) < 1e-6, 'the rim is a circle at the hole\'s center with its radius');
ok(K.profiles(f.sk).regions.length === 1 && K.profiles(f.sk).regions[0].holes.length === 1, 'the converted edges close a profile with a hole, ready to extrude');
ok(toasts.some(t => /Converted 5 entities/.test(t)), 'a message says how many entities came in');
ok(S.pe.tool === 'convert' && d.querySelector('[data-sk="convert"]').classList.contains('on'), 'the Convert Entities tool stays on, its button lit');
toasts.length = 0;
ok(A.convertPicks([{ kind: 'face', i: top }]) === 0 && f.sk.ents.length === 5, 'converting the same face again adds nothing');
await sleep(20); ok(toasts.some(t => /already in the sketch/.test(t)), '...and says it is already there');

// ---- while editing the body stays solid but darker, so nothing behind it shows (ui22 checks more)
let body = null, edges = null; A.scene.traverse(o => { if (o.userData.body) body = o; if (o.isLineSegments2 && o.parent && o.parent.name === 'part-body') edges = o; });
const shade = () => { const a = body.geometry.getAttribute('color').array, n = new Map(); for (let i = 0; i < a.length; i += 3) n.set(a[i], (n.get(a[i]) || 0) + 1); return [...n].sort((x, y) => y[1] - x[1])[0][0]; }; // the most common gray
const dark = body && shade();
ok(body && body.material.opacity === 1 && body.material.depthWrite && edges && edges.material.depthTest, 'while the sketch is edited the body is solid and hides the edges behind it');
P.exitSketch(); await sleep(50);
ok(body.material.opacity === 1 && edges.material.opacity > 0.8 && shade() > dark, 'out of the sketch the body is its normal lighter gray again');

// ---- a new sketch on the Front plane (y = 0, where the block's front face lies): snapping to the body
S.pe.plane = 'XZ'; d.getElementById('pSketch').click();
await until(() => P.editing() && P.editing() !== f, 10000); await sleep(50);
f = P.editing();
const sn = SM.modelSnaps('XZ');
ok(sn && !sn.pts.some(p => p.kind === 'cen') && sn.pts.filter(p => p.kind === 'end').length === 4 && sn.pts.filter(p => p.kind === 'mid').length === 4 && sn.segs.length === 4, 'on the Front plane the front face\'s four corners, four midpoints and four edges are snap targets, and nothing off the plane (the hole)');
A.setTool('line');
await move([40, 0, 20], 4, 3);
ok(S.pe.infer && S.pe.infer.kind === 'end' && near2(S.pe.infer.p, [40, 20]), 'the Line tool snaps to the block\'s corner a few pixels away (' + JSON.stringify(S.pe.infer && S.pe.infer.p) + ')');
ok(S.pe.bhov && S.pe.bhov.kind === 'edge', 'the model edge it snaps to lights up');
await move([30, 0, 20], 0, 3);
ok(S.pe.infer && S.pe.infer.kind === 'on' && Math.abs(S.pe.infer.p[1] - 20) < 1e-6 && S.pe.infer.p[0] > 25 && S.pe.infer.p[0] < 35, 'along a model edge the pointer snaps onto it (' + JSON.stringify(S.pe.infer && S.pe.infer.p) + ')');
await move([20, 0, 20], 2, 2);
ok(S.pe.infer && S.pe.infer.kind === 'mid' && near2(S.pe.infer.p, [20, 20]), 'and to its midpoint');
await click([40, 0, 20], 4, 3); await click([20, 0, 20], 2, 2); key('Escape');
const L = f.sk.ents.find(e => e.t === 'line');
ok(L && near2(L.a, [40, 20]) && near2(L.b, [20, 20]), 'a line drawn from the corner to the midpoint lands exactly on them');
await move([20, 0, 10], 300, 200);
ok(!S.pe.bhov, 'away from the body nothing is lit');

// ---- the Convert Entities tool: an edge, a circle seen edge-on, an edge seen end-on, and a face
A.setTool('convert');
const ci = m.edges.findIndex(e => e.k === 'circle' && e.c[2] > 19);
ok(A.convertPicks([{ kind: 'edge', i: ci }]) === 1 && (() => { const e = f.sk.ents.at(-1); return e.t === 'line' && near2([Math.min(e.a[0], e.b[0]), Math.max(e.a[0], e.b[0])], [15, 25]) && Math.abs(e.a[1] - 20) < 1e-6; })(), 'the top rim seen edge-on from the Front plane comes in as one line, 10 mm wide at the top');
const vi = m.edges.findIndex(e => e.k === 'line' && Math.abs(e.a[0] - e.b[0]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6 && Math.abs(e.a[1] - e.b[1]) > 1);
toasts.length = 0;
ok(A.convertPicks([{ kind: 'edge', i: vi }]) === 0, 'an edge running straight away from the sketch plane gives nothing');
await sleep(20); ok(toasts.some(t => /end-on/.test(t)), '...and says it is seen end-on');
const n0 = f.sk.ents.length;
await move([20, 0, 10]);
ok(S.pe.bhov && S.pe.bhov.kind === 'face', 'with the tool, the face under the mouse lights up');
await click([20, 0, 10]);
ok(f.sk.ents.length === n0 + 4 && S.pe.st.state !== 'over', 'clicking the front face brings in its four edges (' + (f.sk.ents.length - n0) + ')');

// ---- faded: the other sketch is drawn lighter while this one is edited
const grays = []; A.scene.traverse(o => { if (o.material && o.material.color && o.isLineSegments2 && o.parent && o.parent.parent && o.parent.parent.name !== 'part-body') grays.push(o.material.color.getHexString()); });
ok(grays.includes('c4cad1'), 'other sketches are drawn in a faded gray while this one is edited');
P.exitSketch(); await sleep(50);

// ---- arcs: a slot-shaped block, its top face converted keeps two arcs, fully defined
const s1 = K.newSketch(); K.addSlot(s1, [0, 0], [30, 0], [0, 8]);
F.openPartFile('slot.part.json', box('Slot', s1, 10));
await until(() => S.pe.full && S.pe.full.mesh && S.pe.full.mesh !== m && !S.pe.busy, 60000);
const m2 = S.pe.full.mesh, t2 = m2.faces.findIndex(x => x.k === 'plane' && x.n[2] > 0.9);
F.selectOnBody({ kind: 'face', i: t2, info: m2.faces[t2], point: [10, 0, 10] });
d.querySelector('[data-sk="convert"]').click();
await until(() => P.editing() && P.editing().sk.ents.length, 10000); await sleep(50);
f = P.editing();
const arcs = f.sk.ents.filter(e => e.t === 'arc');
ok(arcs.length === 2 && arcs.every(a => Math.abs(a.r - 8) < 1e-6 && Math.abs(K.arcSpan(a) - Math.PI) < 1e-3), 'the slot\'s round ends come in as two half arcs of radius 8');
ok(S.pe.st.state === 'full' && !S.pe.st.redundant.length, 'fixed arcs are fully defined, with no redundant relation');
ok(K.profiles(f.sk).regions.length === 1 && Math.abs(Math.abs(K.profiles(f.sk).regions[0].outer.area) - (30 * 16 + Math.PI * 64)) < 2, 'and close the slot\'s profile');
// a Fix on a circle drawn by hand holds it (it used to stop the solver)
const C2 = K.addCircle(f.sk, [60, 0], 4); K.constrain(f.sk, 'fix', [C2.id]); P.resolve();
ok(S.pe.st.ok && S.pe.st.state === 'full', 'a Fix relation on a circle holds its center and radius');
P.exitSketch(); await sleep(50);

// ---- assembly: a mate picks a straight or a circular edge as an axis
d.getElementById('bAsm').click(); await sleep(50);
const W = A.world, meshOf = id => { const r = W.rt.get(id); return r && r.own.find(x => x.userData.cad); };
const fi = d.getElementById('fAsmIns');
const ins = (name, text) => { Object.defineProperty(fi, 'files', { configurable: true, value: [{ name, text: async () => text }] }); fi.dispatchEvent(new w.Event('change')); };
const sr = K.newSketch(); K.addRect(sr, [0, 0], [200, 40]);
ins('rail.part.json', box('Rail', sr, 20)); await until(() => S.doc.items.length === 1 && meshOf(S.doc.items[0].id));
const sc = K.newSketch(); K.addRect(sc, [0, 0], [40, 40]); K.addCircle(sc, [20, 20], 6);
ins('car.part.json', box('Carriage', sc, 20)); await until(() => S.doc.items.length === 2 && meshOf(S.doc.items[1].id));
const [rail, car] = S.doc.items, mc = meshOf(car.id), mr = meshOf(rail.id);
mc.updateWorldMatrix(true, false);
{ const c = mc.localToWorld(new V(20, 20, 10)); A.controls.target.copy(c); A.camera.position.set(c.x + 60, c.y - 90, c.z + 70); A.camera.lookAt(c); A.camera.updateMatrixWorld(); A.camera.updateProjectionMatrix(); }
const at = (mesh, p) => { const [x, y] = scr3(mesh.localToWorld(new V(...p)).toArray()); return { clientX: x, clientY: y }; };
let pf = A.pickFeat(at(mc, [20, 0, 20]));
ok(pf && pf.f.k === 'axis' && pf.f.ek === 'line' && pf.f.n.join() === '1,0,0', 'the mouse on a straight edge of a part picks the edge, as an axis along it');
pf = A.pickFeat(at(mc, [8, 8, 20]));
ok(pf && pf.f.k === 'plane' && pf.f.n[2] > 0.9, 'away from the edges the face is picked as before');
pf = A.pickFeat(at(mc, [20 + 6 * Math.cos(2), 20 + 6 * Math.sin(2), 20]));
ok(pf && pf.f.ek === 'circle' && pf.f.p.join() === '20,20,20' && Math.abs(pf.f.n[2]) > 0.99, 'the hole\'s rim is picked as the axis through its center');
A.openMate();
const ea = A.pickFeat(at(mc, [20, 0, 20])).f, eb = A.pickFeat(at(mr, [150, 0, 20])).f;
A.mateClick(ea); A.mateClick(eb);
ok(S.mate.a && S.mate.b && /edge/i.test(d.body.textContent), 'both edges fill the mate\'s selections, named as edges');
A.mateOK(); A.mateCancel(); await sleep(300);
const cw1 = mc.localToWorld(new V(0, 0, 20)), cw2 = mc.localToWorld(new V(40, 0, 20)), rw = mr.localToWorld(new V(0, 0, 20));
ok(S.doc.mates.length === 1 && Math.abs(cw1.y - rw.y) < 1e-3 && Math.abs(cw1.z - rw.z) < 1e-3 && Math.abs(cw2.y - rw.y) < 1e-3 && Math.abs(cw2.z - rw.z) < 1e-3, 'the mate lines the carriage\'s edge up with the rail\'s edge');
ok(S.dof[car.id] && S.dof[car.id].n === 2, 'leaving it free to slide along and turn about that edge (' + (S.dof[car.id] && S.dof[car.id].n) + ' DOF)');

ok(!errs.length, 'no errors in the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
cw.stop();
w.close(); process.exit(process.exitCode || 0);
