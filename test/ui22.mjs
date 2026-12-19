// Quick sketches and the Modify box, on the real OpenCascade kernel in the built page, as in SolidWorks:
// a right-click on a flat face or an origin plane opens its context toolbar (Sketch, Normal To, Hide); Smart
// Dimension opens the Modify box (OK, Cancel, Rebuild, Reverse, D1@Sketch name, spin arrows, wheel, arithmetic);
// selected faces and edges are blue; a sketch on a face leaves the body solid so nothing behind it shows; and
// Ctrl-selecting sketch items shows their Properties with every relation that fits (Concentric, Coradial,
// Collinear and more), the relations already on them, their status and For construction.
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


const rclick = (x, y) => { cv.dispatchEvent(pe('pointerdown', x, y, { button: 2, buttons: 2 })); cv.dispatchEvent(pe('pointerup', x, y, { button: 2, buttons: 0 })); };
const menuOpen = () => d.getElementById('cmenu').classList.contains('open');
const camDir = () => A.camera.position.clone().sub(A.controls.target).normalize();
const lines2 = () => { const out = []; A.scene.traverse(o => { if (o.isLineSegments2) out.push(o); }); return out; };

d.getElementById('bPart').click(); await P.sketchSolver(); await sleep(50);
const s0 = K.newSketch(); K.addRect(s0, [0, 0], [40, 40]); K.addCircle(s0, [20, 20], 5);
const s9 = K.newSketch(); K.addLine(s9, [-30, 10], [-10, 10]); K.addLine(s9, [10, 25], [30, 25]);
const doc = JSON.parse(box('Block', s0, 20)); doc.feats.push({ id: 'F3', t: 'sketch', name: 'Sketch2', plane: 'XY', sk: s9 }); doc.n = 3;
F.openPartFile('b.part.json', JSON.stringify(doc));
await until(() => S.pe.full && S.pe.full.mesh && !S.pe.busy, 60000);
const m = S.pe.full.mesh, top = m.faces.findIndex(f => f.k === 'plane' && f.n[2] > 0.9), side = m.faces.findIndex(f => f.k === 'axis');
A.camera.position.set(-60, -80, 90); A.controls.target.set(20, 20, 10); A.controls.update(); await sleep(30);

// ---- 1. right-click on a flat face: its context toolbar, then Sketch from it
rclick(...scr3([8, 8, 20]));
ok(menuOpen() && d.querySelector('#cmenu .mbar') && d.querySelector('#cmenu .mh').textContent === 'Face (flat)', 'a right-click on the top face opens its context toolbar');
ok(S.pe.bsel.length === 1 && S.pe.bsel[0].kind === 'face' && S.pe.bsel[0].i === top, '...and selects that face');
ok(!d.getElementById('cbSketch').disabled && !d.getElementById('cbNormal').disabled, 'Sketch and Normal To are on for a flat face');
d.getElementById('cbSketch').click();
await until(() => P.editing(), 5000); await sleep(30);
let f = P.editing();
const fsk = () => P.editing().sk; // a refused relation is undone, which reloads the part
ok(f && f.plane.o && Math.abs(f.plane.o[2] - 20) < 1e-6 && !menuOpen(), 'Sketch on the toolbar starts a sketch on that face');
ok(camDir().z > 0.999, 'and turns the view Normal To the face');

// ---- 4. the body stays solid and darker while the sketch is edited; lines behind it are hidden
let body = null, edges = null; A.scene.traverse(o => { if (o.userData.body) body = o; if (o.isLineSegments2 && o.parent && o.parent.name === 'part-body') edges = o; });
ok(body.material.opacity === 1 && body.material.depthWrite, 'the body is drawn solid (it hides what is behind it)');
ok(edges.material.depthTest && edges.material.opacity > 0.6, 'the model edges are drawn dark and depth-tested, so hidden edges do not show');
const faint = lines2().filter(o => o.material.color.getHexString() === 'c4cad1');
ok(faint.length && faint.every(o => o.material.depthTest), 'another sketch (Sketch2, under the face) is drawn faint and hidden where the body is in front of it');
P.skEdit(sk => K.addLine(sk, [5, 5], [15, 5]));
const blue = lines2().filter(o => o.material.color.getHexString() !== 'c4cad1' && o.parent && o.parent.parent && o.parent.parent.name !== 'part-body' && o.renderOrder === 20);
ok(blue.length && blue.every(o => !o.material.depthTest), 'the sketch being edited is drawn on top of the face');

// ---- 5. Ctrl-select two items: the Properties of the selection
const c1 = P.skEdit(sk => K.addCircle(sk, [10, 30], 3)), c2 = P.skEdit(sk => K.addCircle(sk, [30, 30], 4));
const sel = refs => { S.pe.sel = refs; P.skEdit(() => { }, { undo: false }); };
sel([c1.id, c2.id]);
const side_ = () => d.getElementById('pside');
const relBtn = t => [...side_().querySelectorAll('[data-rel]')].find(b => b.dataset.rel === t);
ok(side_().textContent.includes('Properties') && d.querySelectorAll('#psSelList .lrow').length === 2, 'two circles picked: Properties lists them under Selected Entities');
ok(['tangent', 'equal', 'concentric', 'coradial', 'fix'].every(relBtn), 'Add Relations offers Tangent, Equal, Concentric, Coradial and Fix for two circles');
ok(relBtn('concentric').querySelector('svg.ri'), 'each relation has its icon');
ok(d.getElementById('psSelSt') && d.getElementById('psSelSt').textContent === 'Under Defined', 'the status of the selection shows: Under Defined');
ok(d.getElementById('psCons') && d.querySelector('#psNear .empty'), 'For construction is offered, and Existing Relations is empty for now');
relBtn('concentric').click();
let k = fsk().cons.find(x => x.t === 'concentric');
ok(k && near2(K.ent(fsk(), c1.id).c, K.ent(fsk(), c2.id).c, 1e-6), 'Concentric puts the two circles on one center');
ok(d.querySelectorAll('#psNear .lrow').length === 1 && d.querySelector('#psNear .lrow').textContent.includes('Concentric'), 'Existing Relations now shows Concentric');
relBtn('equal').click();
ok(Math.abs(K.ent(fsk(), c1.id).r - K.ent(fsk(), c2.id).r) < 1e-6 && d.querySelectorAll('#psNear .lrow').length === 2, 'Equal gives them one radius, and shows in the list');
d.querySelector('#psNear [data-del="' + k.id + '"]').click();
ok(!fsk().cons.some(x => x.t === 'concentric') && S.pe.sel.length === 2, 'the × on a row deletes that relation and the selection stays');
relBtn('coradial').click(); await sleep(20);
ok(fsk().cons.some(x => x.t === 'coradial') ? true : toasts.some(t => /over-define/.test(t)), 'Coradial is added or refused as over-defining (equal radius is already there)');
// a point and a circle: Concentric puts the point on the center
const pt = P.skEdit(sk => K.addPoint(sk, [35, 5]));
sel([pt.id + '.p', c1.id]);
ok(relBtn('concentric') && relBtn('coincident'), 'a point and a circle: Coincident and Concentric are offered');
relBtn('concentric').click(); await sleep(20);
ok(near2(K.ent(fsk(), pt.id).p, K.ent(fsk(), c1.id).c, 1e-6), 'Concentric moves the point to the circle\'s center');
// two lines: Collinear; two others: Horizontal for both at once
const l1 = P.skEdit(sk => K.addLine(sk, [2, 12], [12, 14])), l2 = P.skEdit(sk => K.addLine(sk, [20, 18], [30, 20]));
sel([l1.id, l2.id]);
ok(['parallel', 'perpendicular', 'equal', 'collinear', 'horizontal', 'vertical', 'fix'].every(relBtn), 'two lines: Parallel, Perpendicular, Equal, Collinear, Horizontal, Vertical and Fix are all offered');
relBtn('collinear').click();
const L1 = K.ent(fsk(), l1.id), L2 = K.ent(fsk(), l2.id), crs = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
ok(Math.abs(crs(L1.a, L1.b, L2.a)) < 1e-6 && Math.abs(crs(L1.a, L1.b, L2.b)) < 1e-6, 'Collinear puts both lines on one line');
const l3 = P.skEdit(sk => K.addLine(sk, [2, 2], [8, 4])), l4 = P.skEdit(sk => K.addLine(sk, [12, 3], [18, 6]));
sel([l3.id, l4.id]); relBtn('horizontal').click();
const L3 = K.ent(fsk(), l3.id), L4 = K.ent(fsk(), l4.id);
ok(fsk().cons.filter(x => x.t === 'horizontal').length === 2 && Math.abs(L3.a[1] - L3.b[1]) < 1e-6 && Math.abs(L4.a[1] - L4.b[1]) < 1e-6, 'Horizontal with two lines picked makes both level, one relation each');
d.getElementById('psCons').click(); d.getElementById('psCons').dispatchEvent(new w.Event('change'));
ok(K.ent(fsk(), l3.id).cons && K.ent(fsk(), l4.id).cons, 'For construction turns both into construction lines');
sel([]);
ok(side_().textContent.includes('Existing Relations (') && !d.getElementById('psSelList'), 'with nothing picked the PropertyManager lists all the sketch\'s relations again');

// ---- 2. the Modify box of Smart Dimension
const ln = P.skEdit(sk => K.addLine(sk, [5, 35], [15, 35]));
const dk = P.addRelation('distance', [ln.id]);
const len = () => K.dist(K.ent(fsk(), ln.id).a, K.ent(fsk(), ln.id).b);
const nDims = fsk().cons.filter(x => K.DIMS.has(x.t)).length;
A.editDim(dk.id); await sleep(10);
let dlg = d.querySelector('.dimdlg'), box2 = dlg && dlg.querySelector('.dimed');
ok(dlg && dlg.querySelector('.ddh').textContent === 'Modify' && box2.value === '10', 'Smart Dimension opens the Modify box with the value, 10');
ok(dlg.querySelector('.ddn').textContent === `D${nDims}@${f.name}` && dlg.querySelector('.ddu').textContent === 'mm', 'it names the dimension D' + nDims + '@' + f.name + ' and shows the unit');
ok(['ok', 'cancel', 'rebuild', 'rev', 'up', 'dn'].every(a => dlg.querySelector(`[data-a="${a}"]`)) && dlg.querySelector('[data-a="rev"]').disabled, 'it has OK, Cancel, Rebuild, Reverse (off for a plain length) and the spin arrows');
box2.value = '10+5'; box2.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter' }));
ok(!d.querySelector('.dimdlg') && Math.abs(len() - 15) < 1e-6 && Math.abs(dk.v - 15) < 1e-9, 'typing 10+5 and Enter makes the line 15 mm');
const u0 = S.pe.undo.length;
A.editDim(dk.id); dlg = d.querySelector('.dimdlg');
dlg.querySelector('[data-a="up"]').click(); dlg.querySelector('[data-a="up"]').click();
ok(Math.abs(len() - 17) < 1e-6 && dlg.querySelector('.dimed').value === '17', 'the up arrow steps by 1 mm and the sketch follows at once (17)');
dlg.dispatchEvent(new w.WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
ok(Math.abs(len() - 16) < 1e-6, 'the mouse wheel steps it too (16)');
ok(S.pe.undo.length === u0 + 1, 'all the steps in one Modify box make one undo step');
dlg.querySelector('[data-a="cancel"]').click();
ok(!d.querySelector('.dimdlg') && Math.abs(len() - 15) < 1e-6 && S.pe.undo.length === u0, 'Cancel puts back 15 and leaves no undo step');
A.editDim(dk.id); dlg = d.querySelector('.dimdlg'); dlg.querySelector('.dimed').value = '22';
dlg.querySelector('[data-a="rebuild"]').click();
ok(d.querySelector('.dimdlg') && Math.abs(len() - 22) < 1e-6, 'Rebuild tries 22 and keeps the box open');
dlg.querySelector('[data-a="ok"]').click();
ok(!d.querySelector('.dimdlg') && Math.abs(len() - 22) < 1e-6 && S.pe.undo.length === u0 + 1, 'OK keeps 22 as one undo step');
A.editDim(dk.id); await sleep(5); dlg = d.querySelector('.dimdlg'); dlg.querySelector('.dimed').value = '30';
d.getElementById('pside').dispatchEvent(pe('pointerdown', 5, 5));
ok(!d.querySelector('.dimdlg') && Math.abs(len() - 30) < 1e-6, 'a click outside the box accepts the value (30)');
A.editDim(dk.id); dlg = d.querySelector('.dimdlg'); dlg.querySelector('.dimed').value = 'abc';
toasts.length = 0; dlg.querySelector('[data-a="rebuild"]').click(); await sleep(10);
ok(d.querySelector('.dimdlg') && Math.abs(len() - 30) < 1e-6 && toasts.some(t => /Type a number/.test(t)), 'text that is not a number is refused with a message');
dlg.querySelector('.dimed').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
ok(!d.querySelector('.dimdlg') && Math.abs(len() - 30) < 1e-6, 'Esc closes the box and keeps 30');
// a horizontal distance can be reversed
const p1 = P.skEdit(sk => K.addPoint(sk, [2, 2])), p2 = P.skEdit(sk => K.addPoint(sk, [9, 4]));
const dx = P.addRelation('dx', [p1.id + '.p', p2.id + '.p']);
A.editDim(dx.id); dlg = d.querySelector('.dimdlg');
ok(!dlg.querySelector('[data-a="rev"]').disabled, 'Reverse is on for a horizontal distance');
dlg.querySelector('[data-a="rev"]').click(); dlg.querySelector('[data-a="ok"]').click();
ok(Math.abs(K.ent(fsk(), p2.id).p[0] - K.ent(fsk(), p1.id).p[0] + 7) < 1e-6, 'Reverse puts the point 7 mm on the other side');
const pv = A.parseValue;
ok(pv('10+2.5') === 12.5 && pv('(40-4)/2') === 18 && pv('=5*2') === 10 && pv('2cm') === 20 && Math.abs(pv('1in') - 25.4) < 1e-9 && pv('3,5') === 3.5, 'the box reads arithmetic and units: 10+2.5, (40-4)/2, =5*2, 2cm, 1in, 3,5');
ok(Number.isNaN(pv('abc')) && Number.isNaN(pv('2+')) && Number.isNaN(pv('30mm', true)) && pv('30°', true) === 30 && pv('45deg', true) === 45, 'and refuses what is not a number, or a length for an angle');

// ---- 3. selected faces and edges are blue, as in SolidWorks
P.exitSketch(); await sleep(30);
const ei = m.edges.findIndex(e => e.k === 'line');
F.selectOnBody({ kind: 'edge', i: ei, info: m.edges[ei], point: [0, 0, 0] }); await sleep(10);
ok(lines2().some(o => o.material.color.getHexString() === '1f7cff'), 'a selected edge is drawn in SolidWorks blue');
A.scene.traverse(o => { if (o.userData.body) body = o; });
F.selectOnBody({ kind: 'face', i: side, info: m.faces[side], point: [0, 0, 0] }); await sleep(10);
const ca = body.geometry.getAttribute('color').array; let nb = 0; for (let i = 0; i < ca.length; i += 3) if (ca[i] < 0.3 && Math.abs(ca[i + 2] - 1) < 1e-3) nb++;
ok(nb > 0, 'a selected face is painted light blue');
F.selectOnBody(null);

// ---- 1b. right-click on a round face: no Sketch; on a plane in the tree: Sketch, Normal To, Hide
const sf = m.faces[side];
ok(sf && sf.k === 'axis', 'the hole wall is a round face');
const row = d.querySelector('[data-pl="XZ"]');
row.dispatchEvent(new w.MouseEvent('contextmenu', { clientX: 50, clientY: 120, bubbles: true, cancelable: true }));
ok(menuOpen() && d.getElementById('cbSketch') && d.getElementById('cbNormal') && d.getElementById('cbHide'), 'right-click on Front Plane in the tree shows the toolbar: Sketch, Normal To, Hide');
d.getElementById('cbNormal').click();
const n = K.frameOf('XZ').n;
ok(Math.abs(Math.abs(camDir().dot(new V(...n))) - 1) < 1e-3 && !menuOpen(), 'Normal To turns the view straight at Front Plane');
row.dispatchEvent(new w.MouseEvent('contextmenu', { clientX: 50, clientY: 120, bubbles: true, cancelable: true }));
d.getElementById('cbHide').click();
ok(S.part.hidePlanes ? S.part.hidePlanes.includes('XZ') : d.querySelector('[data-pl="XZ"]').classList.contains('hid'), 'Hide on the toolbar hides the plane');
d.querySelector('[data-pl="XZ"]').dispatchEvent(new w.MouseEvent('contextmenu', { clientX: 50, clientY: 120, bubbles: true, cancelable: true }));
d.getElementById('cbSketch').click();
await until(() => P.editing() && P.editing().plane === 'XZ', 5000);
ok(P.editing() && P.editing().plane === 'XZ', 'Sketch on the toolbar starts a sketch on Front Plane');
P.exitSketch(); await sleep(30);
// a right-click on empty space opens nothing; in a sketch it still only ends the tool in progress
rclick(990, 690);
ok(!menuOpen(), 'a right-click on empty space opens no menu');

// in an empty part a right-click on an origin plane in the graphics area opens the same toolbar and picks it
d.getElementById('bPartNew').click(); await sleep(50);
for (const k of ['XY', 'XZ', 'YZ']) if (d.querySelector(`[data-pl="${k}"]`).classList.contains('hid')) d.querySelector(`[data-eye="${k}"]`).click();
A.camera.position.set(0, 0, 300); A.controls.target.set(0, 0, 0); A.camera.up.set(0, 1, 0); A.controls.update(); await sleep(30);
rclick(...scr3([15, 12, 0]));
ok(menuOpen() && d.querySelector('#cmenu .mh').textContent === 'Top Plane (XY)' && S.pe.plane === 'XY' && d.getElementById('cbSketch'), 'a right-click on Top Plane in the graphics area picks it and shows the toolbar');
d.getElementById('cbSketch').click();
await until(() => P.editing() && P.editing().plane === 'XY', 5000);
ok(P.editing() && P.editing().plane === 'XY', '...and Sketch starts a sketch on it');
P.exitSketch(); await sleep(20);

// the browser's own right-click menu never opens over the app: on Windows its contextmenu event comes after the
// button is up, aimed at the app's menu that just opened under the pointer; text boxes keep it for Copy/Paste
const ctx = el => { const e = new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }); el.dispatchEvent(e); return e.defaultPrevented; };
rclick(...scr3([15, 12, 0]));
ok(menuOpen() && ctx(d.getElementById('cmenu')) && ctx(d.querySelector('#cmenu button')), 'a contextmenu event on the app\'s open menu is blocked, so the browser menu does not cover it');
ok(ctx(cv) && ctx(d.getElementById('stage')) && ctx(d.getElementById('pside')) && ctx(d.body), 'and on the view, the panels and the page');
ok(!ctx(d.getElementById('pName')), 'a text box still gets the browser menu (Copy, Paste)');
d.getElementById('cmenu').classList.remove('open');

ok(!errs.length, 'no errors: ' + errs.join(' | '));
process.exit();
