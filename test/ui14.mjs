// Moving from the old Component Designer, in the built page on the real OpenCascade kernel: the bundled
// Slide Unit and Rotary Table are B-rep parts now and still mate, move and run in the line; a component
// file from the old designer still opens and its parts convert (all, or one) into Part environment parts
// in the same place; Edit Part opens a part in the Part environment and Back puts the change in every
// copy, with the mates moved to the new faces; a one-body STEP part becomes editable the same way.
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
await sleep(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part, W = A.world;
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
function scr3(p) { A.camera.updateMatrixWorld(); const v = A.camera.position.clone().set(...p).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; }
function click3(p) { const [x, y] = scr3(p); cv.dispatchEvent(pe('pointermove', x, y, { buttons: 0 })); cv.dispatchEvent(pe('pointerdown', x, y)); cv.dispatchEvent(pe('pointerup', x, y, { buttons: 0 })); }
const btn = sel => d.querySelector(sel);
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const vis = el => !!el && w.getComputedStyle(el).display !== 'none';
const meshOf = id => { const r = W.rt.get(id); return r && r.own.find(m => m.userData.cad); };
const built = () => S.doc.items.every(i => meshOf(i.id));
const wpos = id => { const r = W.rt.get(id); r.g.updateMatrixWorld(true); const e = r.g.matrixWorld.elements; return [e[12], e[13], e[14]]; };
// a hit on B-rep face fi of a part's mesh, as the raycaster gives it
function faceHit(id, test) {
  const m = meshOf(id), c = m.userData.cad;
  for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (test(f)) return { object: m, faceIndex: c.groups[g] / 3, face: { normal: new A.camera.position.constructor(0, 0, 1) }, point: m.localToWorld(new A.camera.position.constructor(...f.p)) }; }
  return null;
}
const pickOn = (id, test) => A.featFromHit(W, faceHit(id, test));
async function file(n) { await until(() => saved.length >= n); return saved[n - 1]; }
const pe2 = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
const clickEnt = sel => { const en = d.querySelector(sel); en.dispatchEvent(pe2('pointerdown', 5, 5)); en.dispatchEvent(pe2('pointerup', 5, 5)); };
const wx = id => { const v = W.root.position.clone(); W.rt.get(id).g.getWorldPosition(v); return v; };
const pick = (fileEl, name, text) => { Object.defineProperty(fileEl, 'files', { configurable: true, value: [{ name, text: async () => text }] }); fileEl.dispatchEvent(new w.Event('change')); };
const item = id => S.doc.items.find(i => i.id === id);
const paneBtn = sel => d.querySelector('#pane ' + sel);
const legacy = JSON.parse(fs.readFileSync('test/fixtures/legacy-components.json', 'utf8'));
const zTop = it => A.cadReg.bodiesOf(it.src)[it.body || 0].bbox[1][2];

// ---- the bundled Slide Unit is made of B-rep parts and still slides
const slide = A.libList().find(c => c.id === 'slide-unit');
ok(slide && slide.def.items.every(i => i.type === 'cad') && Object.keys(slide.srcs || {}).length === 2, 'the bundled Slide Unit is two Part environment parts, with their part files');
d.querySelector('[data-ledit="slide-unit"]').click();
await until(() => S.mode === 'design' && built());
const car = S.doc.items.find(i => !i.fixed), rail = S.doc.items.find(i => i.fixed);
ok(built() && S.dof[car.id] && S.dof[car.id].n === 1 && S.dof[car.id].free[0].k === 'lin', 'Edit builds them on the kernel and the carriage keeps one sliding DOF');
ok(near(zTop(rail), 30) && near(wx(car.id).z, 30, 1e-6), 'the carriage sits on the 30 mm rail as before');
const x0 = wx(car.id).x, xs = []; A.play(); for (let k = 0; k < 40; k++) { A.advance(0.1); xs.push(wx(car.id).x - x0); } A.play(); A.resetSim(); await sleep(30);
ok(Math.max(...xs) - Math.min(...xs) > 150 && Math.min(...xs) > -201 && Math.max(...xs) < 201, `its motion still plays between -200 and 200: ${Math.min(...xs).toFixed(1)} to ${Math.max(...xs).toFixed(1)} mm`);
btn('#bDsgClose').click();
clickEnt('[data-lib="rotary-table"]');
const subBuilt = () => { const c = S.doc.items[S.doc.items.length - 1]; const s = c && c.type === 'custom' && W.rt.get(c.id).mov.sub; return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };
await until(subBuilt);
ok(subBuilt(), 'the Rotary Table placed in the line is built from its bundled part files');

// ---- a component file from the old designer: its parts convert into Part environment parts
const old = legacy.components.find(c => c.id === 'slide-unit');
btn('#bComp').click();
pick(btn('#fComp'), 'old-slide.component.json', JSON.stringify({ app: 'vsim3d', kind: 'component', v: 1, title: 'Old slide', ...old.def }));
await until(() => S.doc.title === 'Old slide');
ok(S.doc.items.every(i => i.type === 'part') && S.doc.drivers.length === 1, 'a component file from the old designer still opens, with its old parts and motion');
ok(paneBtn('[data-conv="all"]') && /old Component Designer/.test(d.getElementById('pane').textContent), 'the overview offers to convert its 2 old parts');
const oc = S.doc.items.find(i => !i.fixed), before = wx(oc.id), dofB = S.dof[oc.id].n;
A.select(oc.id);
ok(paneBtn(`[data-conv="${oc.id}"]`), 'an old part\'s panel has Convert');
paneBtn(`[data-conv="${oc.id}"]`).click();
await until(() => built() || S.doc.items.filter(i => i.type === 'cad').every(i => meshOf(i.id)));
ok(S.doc.items.filter(i => i.type === 'cad').length === 1 && item(oc.id).type === 'cad', 'Convert on one part converts only that part');
A.select(null);
paneBtn('[data-conv="all"]').click();
await until(() => S.doc.items.every(i => i.type === 'cad') && built());
const oc2 = item(oc.id), after = wx(oc2.id);
ok(S.doc.items.every(i => i.type === 'cad') && built(), 'Convert all turns the rest into Part environment parts, built on the kernel');
ok(after.distanceTo(before) < 1e-6 && S.dof[oc2.id].n === dofB && S.doc.mates.every(m => m.a.mi === 0 && m.b.mi === 0), 'the parts stay where they were, with the same mates and free DOF');
ok(near(A.cadReg.bodiesOf(oc2.src)[0].volume, (100 * 40 - (4 - Math.PI) * 36) * 40, 1e-3), 'the carriage\'s rounded corners are true arcs now');
btn('#bUndo').click();
ok(S.doc.items.filter(i => i.type === 'part').length === 1, 'Undo takes back the conversion');
btn('#bRedo').click(); await until(built);

// ---- Edit Part: the rail goes to the Part environment and comes back taller
const partBefore = w.localStorage.getItem('vsim3d-part');
const r2 = S.doc.items.find(i => i.fixed), c2 = S.doc.items.find(i => !i.fixed), srcBefore = r2.src;
A.select(r2.id);
ok(paneBtn(`[data-epart="${r2.id}"]`), 'a Part environment part has Edit Part on its panel');
paneBtn(`[data-epart="${r2.id}"]`).click();
ok(S.mode === 'part' && d.body.classList.contains('pedit') && vis(btn('#bPartClose .pd')) && !vis(btn('#bPartClose .pl')), 'Edit Part opens the rail in the Part environment, with Back to return');
ok(S.part.name === r2.name && S.part.feats.some(f => f.t === 'extrude' && f.d === 30), 'the Part environment shows the rail\'s own features');
S.part.feats.find(f => f.t === 'extrude').d = 50;
btn('#bPartClose').click();
ok(S.mode === 'design' && S.design.env === 'comp' && !d.body.classList.contains('pedit'), 'Back returns to the Library environment');
await until(() => r2.src !== srcBefore || item(r2.id).src !== srcBefore);
await until(() => built() && near(zTop(item(r2.id)), 50) && near(wx(c2.id).z, 50, 1e-6));
ok(near(zTop(item(r2.id)), 50), 'the rail is 50 mm tall now');
ok(near(wx(c2.id).z, 50, 1e-6), 'the carriage\'s mate moved to the new top face: it sits at 50 mm');
ok(w.localStorage.getItem('vsim3d-part') === partBefore, 'the Part environment\'s own part is left as it was');
ok(!A.factory.group.visible, 'the factory hall stays hidden in the designer');
btn('#bUndo').click(); await until(() => built() && near(wx(c2.id).z, 30, 1e-6));
ok(item(r2.id).src === srcBefore && near(wx(c2.id).z, 30, 1e-6), 'Undo puts the old rail and its mate back');

// ---- a one-body STEP part is edited the same way, as an imported body
const boxStep = (await A.cad('box', { x: 20, y: 30, z: 40 })).step;
const fi = btn('#fAsmIns');
pick(fi, 'block.step', boxStep);
await until(() => S.doc.items.length === 3 && built());
const blk = S.doc.items[2];
ok(A.cadSrc.getSrc(blk.src).kind === 'step', 'a STEP block is inserted');
A.select(blk.id);
paneBtn(`[data-epart="${blk.id}"]`).click();
ok(S.mode === 'part' && S.part.feats[0].t === 'import', 'Edit Part opens it as an imported body');
btn('#bPartClose').click();
await until(() => A.cadSrc.getSrc(item(blk.id).src).kind === 'part' && built());
ok(A.cadSrc.getSrc(item(blk.id).src).kind === 'part' && near(A.cadReg.bodiesOf(item(blk.id).src)[0].volume, 24000, 1e-6), 'Back makes it a Part environment part of the same block');
btn('#bDsgClose').click();

ok(!errs.length, 'no errors in the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
cw.stop();
w.close(); process.exit(process.exitCode || 0);
