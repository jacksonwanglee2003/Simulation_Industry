// The Part environment and its 2D sketch in the built page: open it, sketch on the Top plane with the
// mouse, add relations and dimensions from the PropertyManager until it is fully defined, then exit,
// close and reopen the part.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
const html = fs.readFileSync('dist/mo-phong-he-thong-3d.html', 'utf8');
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => { const m = e.detail?.stack || e.message; if (!/getContext|navigation to another/.test(m)) errs.push('jsdomError: ' + m); }); vc.on('error', e => errs.push('console.error: ' + e)); vc.on('warn', () => { });
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: vc,
  beforeParse(w) {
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

// ---- open the Part environment
ok(d.getElementById('planegcs-wasm').textContent.length > 600000, 'the sketch solver (PlaneGCS) is inlined in the page');
d.getElementById('bPart').click();
ok(S.mode === 'part' && d.body.classList.contains('part'), 'Part opens the Part environment');
ok(!A.world.root.visible, 'the production line is hidden while a part is open');
ok(d.querySelectorAll('#ptree [data-pl]').length === 3 && d.querySelector('#ptree').textContent.includes('Top Plane (XY)'), 'the FeatureManager lists the Top, Front and Right planes');
await P.sketchSolver(); await wait(50);

// ---- start a sketch on the Top plane
d.querySelector('#ptree [data-pl="XY"]').click();
ok(S.pe.plane === 'XY' && d.getElementById('prompt').textContent.includes('Top Plane'), 'clicking Top Plane picks it');
d.getElementById('pSketch').click();
ok(S.part.feats.length === 1 && S.part.feats[0].name === 'Sketch1' && S.pe.fi === 0, 'Sketch makes Sketch1 on the picked plane and opens it');
ok(d.body.classList.contains('sketch') && !d.getElementById('pExit').hidden, 'the drawing tools and Exit Sketch show while sketching');
ok(S.pe.tool === 'line' && d.querySelector('[data-sk="line"]').classList.contains('on'), 'the Line tool is ready');

// ---- draw a rectangle with the mouse, its first corner on the origin
key('r');
ok(S.pe.tool === 'rect', 'R picks the Rectangle tool');
click([0, 0]); click([100, 40]);
let lines = sk().ents.filter(e => e.t === 'line');
ok(lines.length === 4, 'two clicks draw a rectangle of four lines');
ok(sk().cons.some(k => k.t === 'coincident' && k.r.includes('O')), 'the click on the origin made the corner Coincident with it');
ok(S.pe.st.state === 'under' && S.pe.st.dof === 2, 'the rectangle is under defined with 2 degrees of freedom (its size)');
ok(d.getElementById('cnt').textContent === 'Under Defined', 'the status bar says Under Defined');
ok(d.querySelector('#pside .skst.under') && d.querySelector('#pside').textContent.includes('2 degrees of freedom'), 'the PropertyManager says how many degrees of freedom are left');
const bottom = lines.find(l => Math.abs(l.a[1]) < 1e-6 && Math.abs(l.b[1]) < 1e-6), side = lines.find(l => Math.abs(l.a[0] - l.b[0]) < 1e-6 && l.a[0] > 50);
ok(bottom && side && Math.abs(Math.abs(bottom.a[0] - bottom.b[0]) - 100) < 1e-6, 'the bottom side is 100 mm long, as drawn');

// ---- select the bottom line and add a dimension from the PropertyManager
key('Escape');
ok(S.pe.tool === 'select', 'Esc goes back to Select');
click([50, 0]);
ok(S.pe.sel.length === 1 && S.pe.sel[0] === bottom.id, 'clicking the bottom line selects it');
ok(btn('#pside [data-rel]', 'Horizontal') && btn('#pside [data-rel]', 'Distance'), 'Add Relations offers Horizontal, and a Distance dimension, for one line');
btn('#pside [data-rel]', 'Distance').click();
let dim = sk().cons.find(k => k.t === 'distance');
ok(dim && Math.abs(dim.v - 100) < 1e-6 && S.pe.st.dof === 1, 'the Distance dimension takes the current length, 100 mm, and leaves 1 degree of freedom');
const inp = d.querySelector('#pside [data-dv]');
ok(inp && +inp.value === 100, 'the dimension is selected and its value shows in the PropertyManager');
inp.value = '120'; inp.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(Math.abs(K.dist(bottom.a, bottom.b) - 120) < 1e-6, 'typing 120 makes the bottom side 120 mm long');
ok(d.querySelectorAll('#skov .dim').length === 1 && d.querySelector('#skov .dim').textContent === '120', 'the dimension shows as a label on the sketch');

// ---- the last dimension makes it fully defined
P.addRelation('distance', [side.id]);
ok(S.pe.st.state === 'full' && S.pe.st.dof === 0, 'a height dimension makes the sketch fully defined');
ok(d.getElementById('cnt').textContent === 'Fully Defined' && d.querySelector('#pside .skst.full'), 'the status bar and PropertyManager say Fully Defined');

// ---- a relation that over-defines is refused
const nc = sk().cons.length;
S.pe.sel = [side.id]; P.skEdit(() => { }, { undo: false });
btn('#pside [data-rel]', 'Horizontal').click();
ok(sk().cons.length === nc && S.pe.st.state === 'full', 'Horizontal on an upright side is refused and the sketch stays fully defined');

// ---- a circle, then undo it
key('c'); click([60, 20]); click([70, 20]);
ok(sk().ents.some(e => e.t === 'circle') && S.pe.st.state === 'under', 'a circle drawn with two clicks is under defined');
key('z', { ctrlKey: true });
ok(!sk().ents.some(e => e.t === 'circle') && S.pe.st.state === 'full', 'Ctrl+Z takes the circle away again');

// ---- slot, construction and trim through the ribbon
d.querySelector('[data-sk="slot"]').click();
ok(S.pe.tool === 'slot', 'the ribbon picks the Slot tool');
key('Escape');
d.getElementById('pCons').click();
ok(S.pe.cons === true, 'Construction with nothing selected draws new geometry as construction');
d.getElementById('pCons').click();

// ---- exit, close and reopen
d.getElementById('pExit').click();
ok(S.pe.fi === -1 && !d.body.classList.contains('sketch'), 'Exit Sketch closes the sketch');
ok(d.querySelector('#ptree [data-fi="0"]').textContent.includes('Sketch1') && !d.querySelector('#ptree [data-fi="0"]').textContent.includes('(-)'), 'the tree lists Sketch1 with no (-) mark, since it is fully defined');
await wait(400);
const saved = JSON.parse(w.localStorage.getItem('vsim3d-part'));
ok(saved && saved.kind === 'part' && saved.feats.length === 1 && saved.feats[0].sk.ents.length === 4, 'the part is saved in this browser');
d.getElementById('bPartClose').click();
ok(S.mode === 'line' && !d.body.classList.contains('part') && A.world.root.visible, 'Back to Line closes the Part environment and shows the line again');
d.getElementById('bPart').click(); await wait(50);
ok(S.mode === 'part' && S.part.feats.length === 1 && S.part.feats[0].sk.cons.some(k => k.t === 'distance' && Math.abs(k.v - 120) < 1e-6), 'opening Part again brings back Sketch1 and its dimensions');
d.querySelector('#ptree [data-fi="0"]').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }));
ok(S.pe.fi === 0 && S.pe.st && S.pe.st.state === 'full', 'double-clicking Sketch1 edits it again, still fully defined');
key('Escape'); key('Enter');
ok(S.pe.fi === -1, 'Enter exits the sketch');
d.querySelector('#ptree [data-dl="0"]').click();
ok(S.part.feats.length === 0, 'Delete in the tree removes the sketch');
key('z', { ctrlKey: true });
ok(S.part.feats.length === 1, 'Ctrl+Z brings it back');

// ---- a sketch on the Front plane maps to XZ
P.startSketch('XZ');
ok(S.part.feats[1].plane === 'XZ' && S.pe.fi === 1, 'a second sketch can go on the Front plane');
d.getElementById('pExit').click();
d.getElementById('bPartClose').click();

ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
w.close(); process.exit(process.exitCode || 0);
