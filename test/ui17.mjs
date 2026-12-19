// SolidWorks-style sketch inference and backgrounds in the built page: a plain white graphics area in
// Part, Assembly and Library (the floor, grid and factory only in Layout), the snap marker and glyph by
// the cursor, Midpoint and dotted inference lines while drawing, Smart Dimension's live preview, and
// Hide/Show of the Top, Front and Right planes.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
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
  }
});
const w = dom.window, d = w.document;
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(300);
const A = w.__app, S = A.S, K = A.sketch, P = A.part;
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
// screen position of a sketch point on the plane being edited (the canvas is 1000 × 700)
function scr(p, plane = 'XY') {
  A.camera.updateMatrixWorld();
  const v = A.camera.position.clone().set(...K.to3(plane, p)).project(A.camera);
  return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700];
}
function click(p, o = {}) { const [x, y] = scr(p); cv.dispatchEvent(pe('pointerdown', x, y, o)); cv.dispatchEvent(pe('pointerup', x, y, { buttons: 0, ...o })); }
const sk = () => P.editing().sk;
const btn = (sel, txt) => [...d.querySelectorAll(sel)].find(b => b.textContent.trim().includes(txt));

function move(p) { const [x, y] = scr(p); cv.dispatchEvent(pe('pointermove', x, y, { buttons: 0 })); }
const hov = async p => { await wait(40); move(p); };
const floor = () => A.scene.children.find(o => o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 40000);
const plainWhite = () => A.scene.background && A.scene.background.isColor && A.scene.background.getHexString() === 'ffffff';

// ---- backgrounds
ok(S.mode === 'line' && !plainWhite() && floor().visible && A.grid.visible, 'Layout keeps its floor, grid and soft gradient background');
d.getElementById('bPart').click(); await P.sketchSolver(); await wait(50);
ok(S.mode === 'part' && plainWhite() && !floor().visible && !A.grid.visible && !A.factory.group.visible, 'Part shows a plain white background with no floor, grid or factory');
ok(d.getElementById('stage').style.background.replace(/\s/g, '').includes('255,255,255') || d.getElementById('stage').style.background === '#ffffff', 'the graphics area behind the canvas is white too');
ok(d.querySelector('#sb [data-set="grid"]').classList.contains('line-only'), 'the Grid switch belongs to Layout only');

// ---- draw a line, then snap to its middle
d.querySelector('#ptree [data-pl="XY"]').click();
d.getElementById('pSketch').click();
ok(S.pe.tool === 'line', 'a new sketch starts with the Line tool');
click([20, 30]); click([120, 30]); key('Escape');
const L1 = sk().ents.find(e => e.t === 'line');
ok(L1 && sk().cons.some(k => k.t === 'horizontal' && k.r[0] === L1.id), 'a level line takes Horizontal');
key('l');
await hov([71, 31]);
ok(S.pe.infer && S.pe.infer.kind === 'mid', 'near the middle of the line the pointer snaps to its midpoint');
const g = d.querySelector('#skov .snapg');
ok(g && g.title.includes('Midpoint') && g.querySelector('svg'), 'a Midpoint glyph shows by the cursor');
click([71, 31]);
await hov([70.5, 80]);
ok(S.pe.infer && (S.pe.infer.rel === 'vertical'), 'going straight up from it, the line shows the Vertical glyph');
click([70.5, 80]); key('Escape');
const L2 = sk().ents.filter(e => e.t === 'line')[1];
ok(L2 && sk().cons.some(k => k.t === 'midpoint' && k.r[0] === L2.id + '.a' && k.r[1] === L1.id), 'the new line starts with a Midpoint relation on the first line');
ok(sk().cons.some(k => k.t === 'vertical' && k.r[0] === L2.id) && Math.abs(L2.b[0] - 70) < 1e-6, 'and takes Vertical, standing at x = 70');
ok([...d.querySelectorAll('#skov .rel')].some(el => el.title === 'Midpoint'), 'the sketch shows the Midpoint relation');

// ---- a dotted inference line from an end point
key('l');
await hov([120.6, 140]);
ok(S.pe.infer && S.pe.infer.kind === 'align' && Math.abs(S.pe.infer.p[0] - 120) < 1e-6 && S.pe.infer.guides.length, 'straight above the end of the first line, a dotted inference line lines the pointer up with it');
key('Escape');

// ---- Smart Dimension follows the pointer before it is placed
key('d');
ok(S.pe.tool === 'dim', 'D picks Smart Dimension');
await hov([120.4, 30.3]);
ok(S.pe.infer && S.pe.infer.kind === 'end' && S.pe.hover === L1.id + '.b', 'Smart Dimension lights up the end point under the pointer');
click([60, 30]);
await hov([60, 10]);
const pv = d.querySelector('#skov .dim.prev');
ok(S.pe.dimPrev && pv && pv.textContent === '100', 'with the line picked, a 100 mm dimension follows the pointer');
click([60, 10]);
const dim = sk().cons.find(k => k.t === 'distance' || k.t === 'dx');
ok(dim && Math.abs(Math.abs(dim.v) - 100) < 1e-6 && !S.pe.dimPrev, 'the click places it');
key('Escape'); key('Escape');
d.getElementById('pExit').click();
d.getElementById('bPartClose').click();
ok(S.mode === 'line' && !plainWhite() && floor().visible && A.grid.visible === !!S.set.grid, 'back in Layout the floor, grid and gradient come back');

// ---- Hide and show the origin planes
d.getElementById('bPart').click(); await wait(30);
const planeKeys = () => A.scene.getObjectByName('cad').children[0].children.filter(o => o.isMesh && o.userData.plane).map(o => o.userData.plane).sort().join();
ok(planeKeys() === 'XY,XZ,YZ' && d.querySelectorAll('#ptree [data-eye]').length === 3, 'the three planes show, each with an eye button in the FeatureManager');
d.querySelector('#ptree [data-eye="XY"]').click();
ok(S.part.hidePl.join() === 'XY' && planeKeys() === 'XZ,YZ' && d.querySelector('#ptree [data-pl="XY"]').classList.contains('hid'), 'the eye hides Top Plane in the view and greys it in the tree');
ok(d.querySelector('#ptree [data-eye="XY"]').getAttribute('aria-label').startsWith('Show Top Plane'), 'its eye now offers to show it again');
d.querySelector('#ptree [data-pl="YZ"]').dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 200 }));
const hideBtn = [...d.querySelectorAll('#cmenu button')].find(b => b.textContent.startsWith('Hide') && !b.textContent.includes('All'));
ok(d.getElementById('cmenu').classList.contains('open') && hideBtn, 'right-click on Right Plane opens a menu with Hide');
hideBtn.click();
ok(S.part.hidePl.join() === 'XY,YZ' && planeKeys() === 'XZ', 'Hide from the menu hides Right Plane');
d.querySelector('#ptree [data-pl="XY"]').click();
ok(S.pe.plane === 'XY' && planeKeys() === 'XY,XZ', 'picking a hidden plane in the tree still shows it while it is picked');
d.querySelector('#ptree [data-pl="XY"]').click();
d.getElementById('pPlanes').click();
ok(S.part.hidePl.length === 3 && planeKeys() === '' && !d.getElementById('pPlanes').classList.contains('on'), 'Hide/Show Planes on the view toolbar hides all three');
d.getElementById('pPlanes').click();
ok(!S.part.hidePl.length && planeKeys() === 'XY,XZ,YZ', 'clicking it again shows them all');
d.querySelector('#ptree [data-eye="XZ"]').click(); await wait(400);
ok(JSON.parse(w.localStorage.getItem('vsim3d-part')).hidePl.join() === 'XZ', 'which planes are hidden is saved with the part');
d.querySelector('#ptree [data-eye="XZ"]').click();
d.getElementById('bPartClose').click();

// ---- Assembly
d.getElementById('bAsm').click(); await wait(50);
ok(S.mode === 'design' && plainWhite() && !floor().visible && !A.grid.visible, 'Assembly shows the same plain white background');
A.closeDesigner(false); await wait(20);
ok(S.mode === 'line' && floor().visible, 'leaving Assembly brings the floor back');

ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
w.close(); process.exit(process.exitCode || 0);
