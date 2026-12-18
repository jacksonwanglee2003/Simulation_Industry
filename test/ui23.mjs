// Add Relations with the mouse, as in SolidWorks, in the built page: Ctrl-click two circle centers and the
// origin, and Horizontal (and Vertical) is offered and lines them up; asking again says it is already
// there; a relation that fights the sketch is refused with the reason; Fix works on a side of a rectangle;
// and clicking the origin leaves the view free to turn.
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

const toasts = [];
new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const relBtn = t => [...d.querySelectorAll('#pside [data-rel]')].find(b => b.dataset.rel === t);
const sel = refs => { S.pe.sel = refs; P.skEdit(() => { }, { undo: false }); };

d.getElementById('bPart').click();
await P.sketchSolver(); await wait(50);
d.querySelector('#ptree [data-pl="XY"]').click();
d.getElementById('pSketch').click();
ok(S.pe.fi === 0 && P.editing(), 'a sketch is open on the Top plane');
const c1 = P.skEdit(s => K.addCircle(s, [30, 12], 5)), c2 = P.skEdit(s => K.addCircle(s, [70, -9], 5));
await wait(30);

// ---- Ctrl-click the two centers and the origin
key('Escape'); key('Escape'); S.pe.sel = []; P.skEdit(() => { }, { undo: false });
click([30, 12]); click([70, -9], { ctrlKey: true }); click([0, 0], { ctrlKey: true });
ok(S.pe.sel.length === 3 && S.pe.sel.includes(c1.id + '.c') && S.pe.sel.includes(c2.id + '.c') && S.pe.sel.includes('O'), 'Ctrl-click picks both circle centers and the origin');
ok(d.querySelectorAll('#psSelList .lrow').length === 3 && d.getElementById('psSelList').textContent.includes('Origin'), 'Selected Entities lists all three');
ok(A.controls.enabled, 'after clicking the origin the view can still be turned and zoomed');
ok(relBtn('horizontal') && relBtn('vertical') && relBtn('fix'), 'Add Relations offers Horizontal, Vertical and Fix for them, as in SolidWorks');
relBtn('horizontal').click(); await wait(20);
ok(Math.abs(K.ent(sk(), c1.id).c[1]) < 1e-6 && Math.abs(K.ent(sk(), c2.id).c[1]) < 1e-6, 'Horizontal puts both centers level with the origin');
ok(sk().cons.filter(k => k.t === 'horizontal').length === 2 && d.querySelectorAll('#psNear .lrow').length === 2, 'two Horizontal relations go in and show under Existing Relations');
relBtn('horizontal').click(); await wait(20);
ok(sk().cons.filter(k => k.t === 'horizontal').length === 2 && toasts.some(t => /already there/.test(t)), 'asking again adds nothing and says Horizontal is already there');
// with one of the three pairs already there, the others still go in
sel([c1.id + '.c', c2.id + '.c']);
ok(relBtn('horizontal') && relBtn('coincident') && relBtn('vertical'), 'two centers: Horizontal, Vertical and Coincident are offered');
const und = S.pe.undo.length;
relBtn('horizontal').click(); await wait(20);
ok(sk().cons.filter(k => k.t === 'horizontal').length === 2 && S.pe.undo.length === und, 'Horizontal between the centers is already implied: nothing is added and no empty undo step is left');

// ---- a relation that fights the sketch, and Fix on a rectangle side
P.skEdit(s => K.addRect(s, [-40, 20], [-10, 40]));
const side = sk().ents.filter(e => e.t === 'line')[0];
sel([side.id]);
const nc = sk().cons.length;
relBtn('vertical').click(); await wait(20);
ok(sk().cons.length === nc && toasts.some(t => /conflicts|already set/.test(t)) && S.pe.st.state !== 'over' && S.pe.sel.join() === side.id, 'Vertical on a horizontal side is refused, the sketch is as before and the side stays selected');
ok(Math.hypot(K.ent(sk(), side.id).a[0] - K.ent(sk(), side.id).b[0], K.ent(sk(), side.id).a[1] - K.ent(sk(), side.id).b[1]) > 1, 'the side keeps its length (it is not shrunk to a point)');
relBtn('fix').click(); await wait(20);
ok(sk().cons.some(k => k.t === 'fix' && k.r[0] === side.id) && S.pe.st.state !== 'over', 'Fix on a horizontal side goes in without over-defining the sketch');
ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit();
