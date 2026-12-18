// Fixes from the feature-by-feature review, in the built page on the real OpenCascade kernel:
// an angle dimension shows the angle of the sector its label sits in (26.57°, not 153.43°) and takes a
// typed angle there; Undo past a sketch's creation leaves the sketch; closing and reopening Part during a
// rebuild leaves it ready; Revolve refuses 0°; a pattern refuses more than 100 instances or a zero
// spacing in Direction 2; Revolve says when a profile crosses its axis; deleting a sketch a feature uses
// asks first; Save to Library numbers a name that another component already has; a mate between two
// faces of one part says why it can't be; and deleting the only fixed part fixes the part left.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import { cadWorkerFactory } from './lib/cad-worker.mjs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [], toasts = [];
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
    w.URL.createObjectURL = () => 'blob:test/1'; w.URL.revokeObjectURL = () => { };
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(30); } return false; };
await sleep(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part, F = A.partFeat, W = A.world;
new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const scr = p => { A.camera.updateMatrixWorld(); const v = A.camera.position.clone().set(...K.to3('XY', p)).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; };
async function click(p) { const [x, y] = scr(p); await sleep(45); cv.dispatchEvent(pe('pointermove', x, y, { buttons: 0 })); cv.dispatchEvent(pe('pointerdown', x, y)); cv.dispatchEvent(pe('pointerup', x, y, { buttons: 0 })); }
const sk = () => P.editing().sk;
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const dir = e => Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) * 180 / Math.PI;
const label = id => { const el = d.querySelector(`.dim[data-k="${id}"]`); return el ? el.textContent : ''; };
const typeBox = v => { const b = d.querySelector('.dimed'); if (!b) return false; b.value = v; b.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter' })); return true; };

d.getElementById('bPart').click(); await P.sketchSolver(); await sleep(50);

// ---- angle dimension: the sector the label sits in
P.startSketch('XY');
A.setTool('line'); await click([0, 0]); await click([60, 0]); await click([60, 30]); await click([0, 0]); key('Escape');
const [l1, , l3] = sk().ents.filter(e => e.t === 'line');
ok(near(dir(l3), -153.435, 0.01), 'the closing line of the triangle runs back to the origin, so the two lines\' directions are 153.43° apart');
A.setTool('dim');
await click([30, 0]); await click([45, 22.5]); await click([20, 4]);
let k = sk().cons.at(-1);
ok(k.t === 'angle' && k.sup && /^26\.5[67]°$/.test(label(k.id)), `a label inside the triangle's corner shows the corner's angle: ${label(k.id)}`);
ok(d.querySelector('.dimed') && d.querySelector('.dimed').value === '26.565', 'the box to type the angle starts at 26.565');
typeBox('45'); await sleep(50);
k = sk().cons.find(c => c.id === k.id);
ok(label(k.id) === '45°' && near(dir(K.ent(sk(), l3.id)), -135, 1e-6) && near(dir(K.ent(sk(), l1.id)), 0, 1e-6), 'typing 45 makes the corner 45°');
S.pe.sel = [k.id]; A.setTool('select'); S.pe.sel = [k.id]; key('Shift'); A.setTool('select');
const panelBox = () => d.querySelector(`[data-dv="${k.id}"]`);
await until(() => panelBox(), 2000);
ok(panelBox() && +panelBox().value === 45, 'the PropertyManager shows the same 45°');
if (panelBox()) { panelBox().value = '30'; panelBox().dispatchEvent(new w.Event('change')); await sleep(50); }
ok(label(k.id) === '30°' && near(dir(K.ent(sk(), l3.id)), -150, 1e-6), 'and takes 30° there');
if (panelBox()) { panelBox().value = '180'; panelBox().dispatchEvent(new w.Event('change')); await sleep(50); }
ok(label(k.id) === '30°' && /between 0 and 180/.test(toasts.at(-1)), '180° is refused with a message');
// a label in the open sector beside the corner shows the supplement
const o = [-20, 4], open = K.angleSup(sk(), k.r, o);
ok(!open && K.angleShown({ v: k.v, sup: open }) === 150, 'beside the corner, outside the triangle, the angle shown would be 150°');
P.exitSketch();

// ---- Undo past the creation of the sketch being edited leaves the sketch
P.newPart(); P.startSketch('XY'); P.skEdit(s => K.addRect(s, [0, 0], [100, 40])); A.setTool('line');
key('z', { ctrlKey: true }); key('z', { ctrlKey: true }); await sleep(50);
ok(!S.part.feats.length && S.pe.fi === -1 && !P.editing() && S.pe.tool === 'select' && !d.body.classList.contains('sketch'), 'Undo past the sketch\'s creation leaves sketch mode and its tool');

// ---- closing and reopening Part during a rebuild
P.newPart(); P.startSketch('XY'); P.skEdit(s => K.addRect(s, [0, 0], [50, 50])); P.exitSketch();
d.querySelector('[data-feat="extrude"]').click(); await until(() => S.pe.prev); d.getElementById('pmOk').click();
d.getElementById('bPartClose').click(); d.getElementById('bPart').click();
await until(() => S.pe.full && S.pe.full.mesh, 30000); await sleep(800);
ok(S.pe.busy === 0 && S.pe.full.mesh, `after closing and reopening Part while it rebuilt, it is ready again (busy ${S.pe.busy})`);

// ---- Revolve and pattern limits
async function draft(kind, patch) {
  F.newFeature(kind); if (!S.pe.dlg) return null;
  S.pe.prev = null; F.setDraft(patch); await until(() => S.pe.prev, 60000); await sleep(50);
  const err = S.pe.dlg.err; F.cancelFeature(); return err;
}
ok(/above 0 and up to 360/.test(await draft('revolve', { ang: 0 })), 'Revolve refuses 0°');
ok(/at most 100 instances/.test(await draft('lpattern', { n: 101, d: 60 })), 'a linear pattern refuses 101 instances');
ok(/at most 100 instances/.test(await draft('lpattern', { n: 11, d: 60, dir2: 'Y', n2: 10, d2: 60 })), 'and 11 × 10 in two directions');
ok(/Direction 2/.test(await draft('lpattern', { n: 2, d: 60, dir2: 'Y', n2: 3, d2: 0 })), 'and a zero spacing in Direction 2');
ok(/at most 100 instances/.test(await draft('cpattern', { n: 101 })), 'a circular pattern refuses 101 instances');
ok(await draft('lpattern', { n: 3, d: 60 }) === null, 'a pattern of 3 is fine');
// ---- Revolve of a profile that crosses its axis
async function revolveOf(p0, p1) {
  P.newPart(); P.startSketch('XY'); P.skEdit(s => K.addRect(s, p0, p1)); P.exitSketch();
  return draft('revolve', { axis: 'V' });
}
ok(/crosses the axis of revolution/.test(await revolveOf([-10, 0], [10, 20])), 'Revolve says why it can\'t revolve a profile that crosses its axis');
ok(await revolveOf([0, 0], [10, 20]) === null, 'a profile that only touches the axis revolves');

// ---- deleting a sketch that a feature uses asks, as SolidWorks does
P.newPart(); P.startSketch('XY'); P.skEdit(s => K.addRect(s, [0, 0], [30, 30])); P.exitSketch();
d.querySelector('[data-feat="extrude"]').click(); await until(() => S.pe.prev); d.getElementById('pmOk').click(); await until(() => S.pe.full && S.pe.full.mesh && !S.pe.busy, 30000);
const mbtn = t => [...d.querySelectorAll('#mbox .mf button')].find(b => b.textContent === t);
const modalOpen = () => d.getElementById('modal').classList.contains('open');
S.pe.tsel = 0; key('Delete'); await sleep(50);
ok(modalOpen() && /Confirm Delete/.test(d.getElementById('mbox').textContent) && /Boss-Extrude1/.test(d.getElementById('mbox').textContent) && S.part.feats.length === 2, 'deleting Sketch1 asks first, naming Boss-Extrude1 that uses it');
mbtn('Delete all').click(); await sleep(50);
ok(!modalOpen() && !S.part.feats.length, 'Delete all removes the sketch and the extrude');
key('z', { ctrlKey: true }); await until(() => !S.pe.busy); await sleep(200);
ok(S.part.feats.length === 2, 'one Undo brings both back');
S.pe.tsel = 0; key('Delete'); await sleep(50); mbtn('Delete only Sketch1').click(); await until(() => !S.pe.busy); await sleep(300);
ok(S.part.feats.length === 1 && S.part.feats[0].t === 'extrude', 'Delete only Sketch1 keeps the extrude, which then shows an error');
key('z', { ctrlKey: true }); await until(() => !S.pe.busy); await sleep(200);
S.pe.tsel = 0; key('Delete'); await sleep(50); mbtn('Cancel').click(); await sleep(50);
ok(S.part.feats.length === 2, 'Cancel deletes nothing');
S.pe.tsel = 1; key('Delete'); await sleep(50);
ok(!modalOpen() && S.part.feats.length === 1, 'a feature nothing uses is deleted without asking');
d.getElementById('bPartClose').click(); await sleep(50);

// ---- Save to Library numbers a name another component has
const box = (name, wdt) => { const s = K.newSketch(); K.addRect(s, [0, 0], [wdt, wdt]); return JSON.stringify({ app: 'vsim3d', kind: 'part', v: 1, name, n: 2, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk: s }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: 10 }] }); };
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const built = () => S.doc.items.every(i => { const r = W.rt.get(i.id); return r && r.own.some(m => m.userData.cad); });
for (let i = 0; i < 2; i++) {
  d.getElementById('bComp').click(); await sleep(50);
  pick(d.getElementById('fAsmIns'), 'b.part.json', box('Block', 20)); await until(() => S.doc.items.length === 1 && built());
  S.doc.title = 'Twin block'; d.getElementById('bDsgSave').click(); await sleep(50);
}
const names = A.libList().map(c => c.name).filter(n => n.startsWith('Twin block'));
ok(names.length === 2 && names.includes('Twin block') && names.includes('Twin block (2)'), `a second component saved as Twin block becomes Twin block (2): ${names}`);

// ---- Assembly: a mate between two faces of one part, and deleting the only fixed part
d.getElementById('bAsm').click(); await sleep(50); if (S.doc.items.length) { d.getElementById('bNew').click(); await sleep(50); }
pick(d.getElementById('fAsmIns'), 'rail.part.json', box('Rail', 100)); await until(() => S.doc.items.length === 1 && built());
pick(d.getElementById('fAsmIns'), 'car.part.json', box('Carriage', 20)); await until(() => S.doc.items.length === 2 && built());
const [rail, car] = S.doc.items;
const meshOf = id => W.rt.get(id).own.find(m => m.userData.cad);
function faceHit(id, test) { const m = meshOf(id), c = m.userData.cad; for (let g = 0; g < c.groups.length; g += 3) { const f = c.faces[c.groups[g + 2]]; if (test(f)) return { object: m, faceIndex: c.groups[g] / 3, face: { normal: new A.camera.position.constructor(0, 0, 1) }, point: m.localToWorld(new A.camera.position.constructor(...f.p)) }; } return null; }
const pickOn = (id, test) => A.featFromHit(W, faceHit(id, test));
const toastT = () => d.getElementById('toast').textContent;
A.openMate(); A.mateClick(pickOn(car.id, f => f.k === 'plane' && f.n[2] < -0.9)); A.mateClick(pickOn(car.id, f => f.k === 'plane' && f.n[2] > 0.9));
ok(/same part/.test(toastT()) && S.mate.a && !S.mate.b, 'a second face on the same part is refused with a message that says why');
A.mateOK();
ok(/second face or edge on another part/.test(toastT()) && !S.doc.mates.length, 'OK with one selection says what is missing');
A.mateCancel();
const mate = (a, b) => { A.openMate(); A.mateClick(a); A.mateClick(b); A.mateOK(); A.mateCancel(); };
mate(pickOn(car.id, f => f.k === 'plane' && f.n[2] < -0.9), pickOn(rail.id, f => f.k === 'plane' && f.n[2] > 0.9));
await until(() => S.dof[car.id] && S.dof[car.id].n === 3, 5000);
const wpos = id => { const v = W.root.position.clone(); W.rt.get(id).g.getWorldPosition(v); return v; };
const before = wpos(car.id);
A.select(rail.id); key('Delete'); await sleep(200);
const c2 = S.doc.items.find(i => i.id === car.id);
ok(S.doc.items.length === 1 && c2.fixed && new RegExp(c2.name + ' is now the fixed part').test(toastT()), 'deleting the only fixed part makes the part left the fixed one, and says so');
ok(wpos(car.id).distanceTo(before) < 1e-6, 'it stays where it was');
key('z', { ctrlKey: true }); await until(() => S.doc.items.length === 2 && built(), 10000); await sleep(100);
ok(S.doc.items.find(i => i.id === rail.id).fixed && !S.doc.items.find(i => i.id === car.id).fixed && S.doc.mates.length === 1, 'Undo brings the rail back as the fixed part, with its mate');

ok(!errs.length, 'no errors in the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
cw.stop();
w.close(); process.exit(process.exitCode || 0);
