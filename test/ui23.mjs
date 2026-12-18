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

// ---- the case from the screenshot: two equal circles level with the origin, one 22 from it; Ctrl-pick
// center 1, the origin, then center 2; Symmetric makes the sketch fully defined
d.getElementById('pSketch').click(); await wait(20); // a new sketch on the same plane (Top is still picked)
if (!P.editing() || P.editing().sk.ents.length) { P.exitSketch && P.exitSketch(); d.querySelector('#ptree [data-pl="XY"]').click(); d.getElementById('pSketch').click(); await wait(20); }
const a1 = P.skEdit(s => K.addCircle(s, [25, 3], 10)), a2 = P.skEdit(s => K.addCircle(s, [-20, -2], 10));
key('Escape'); key('Escape');
sel([a2.id, a1.id]); relBtn('equal').click(); await wait(20);
P.addRelation('diameter', [a2.id], 20);
sel([a2.id + '.c', 'O']); relBtn('horizontal').click(); await wait(20);
sel([a1.id + '.c', 'O']); relBtn('horizontal').click(); await wait(20);
P.addRelation('dx', [a2.id + '.c', 'O'], 22);
ok(S.pe.st.state === 'under' && S.pe.st.dof === 1, 'the screenshot sketch: under defined with 1 degree of freedom left');
S.pe.sel = []; P.skEdit(() => { }, { undo: false });
const c1At = [...K.ent(sk(), a1.id).c];
// a hand that shakes a little while Ctrl-picking: the point is picked, not moved
const jclick = (p, o) => { const [x, y] = scr(p); cv.dispatchEvent(pe('pointerdown', x, y, o)); cv.dispatchEvent(pe('pointermove', x + 5, y + 2, o)); cv.dispatchEvent(pe('pointerup', x + 5, y + 2, { buttons: 0, ...o })); };
jclick(c1At, { ctrlKey: true }); click([0, 0], { ctrlKey: true }); jclick(K.ent(sk(), a2.id).c, { ctrlKey: true });
ok(S.pe.sel.join() === [a1.id + '.c', 'O', a2.id + '.c'].join(), 'Ctrl-click center 1, the origin, then center 2: all three stay selected');
ok(K.dist(K.ent(sk(), a1.id).c, c1At) < 1e-9, 'a Ctrl-click that shakes a few pixels does not drag the point');
const objs = kind => { const o = []; A.scene.traverse(x => { if (x.userData && x.userData.kind === kind) o.push(x); }); return o; };
const org = objs('origin')[0];
ok(org && '#' + org.material.color.getHexString() === '#f08c00' && org.material.size > 8, 'the selected origin is drawn orange and larger');
ok(objs('litpts').some(m => m.geometry.attributes.position.count === 2), 'the two selected centers are drawn as larger marks');
ok(relBtn('symmetric'), 'Symmetric is offered for the three points');
relBtn('symmetric').click(); await wait(20);
const sy = sk().cons.find(k => k.t === 'symmetric');
ok(sy && sy.r[2] === 'O' && S.pe.st.state === 'full' && Math.abs(K.ent(sk(), a1.id).c[0] - 22) < 1e-6, 'Symmetric goes in with the origin in the middle, center 1 moves to 22 and the sketch is fully defined');
ok(!toasts.some(t => /Symmetric .*over-define/.test(t)), 'no "over-define" message for it');
// a Horizontal the Symmetric already gives is refused as a repeat
const nk = sk().cons.length;
sel([a1.id + '.c', a2.id + '.c']); relBtn('horizontal').click(); await wait(20);
ok(sk().cons.length === nk && S.pe.st.state === 'full', 'Horizontal between the two centers adds nothing and is not added');

// ---- rows in Selected Entities and Existing Relations light the item up and keep the selection and the scroll
S.pe.sel = [a1.id + '.c', a2.id + '.c', 'O']; S.pe.focus = null; P.skEdit(() => { }, { undo: false });
const nearBox = () => d.getElementById('psNear'), rows = () => [...d.querySelectorAll('#psNear .lrow')];
ok(rows().length >= 5, 'Existing Relations lists the relations on the three points (' + rows().length + ')');
nearBox().scrollTop = 40;
const symRow = rows().find(r => r.dataset.k === sy.id);
symRow.click(); await wait(10);
ok(S.pe.sel.length === 3 && S.pe.focus === sy.id, 'clicking the Symmetric row lights it and leaves the selection as it was');
ok(nearBox().scrollTop === 40 || nearBox().scrollHeight <= nearBox().clientHeight, 'the list keeps its scroll position (it does not jump back up)');
ok(rows().find(r => r.dataset.k === sy.id).classList.contains('on') && rows().filter(r => r.classList.contains('on')).length === 1, 'only the clicked row is highlighted');
ok(!d.querySelector('#pside [data-dv]'), 'no Value box pops up and shifts the panel');
ok(d.querySelector(`#skov .rel.on[data-k="${sy.id}"]`), 'the Symmetric mark in the sketch is lit');
ok(objs('litpts').some(m => m.geometry.attributes.position.count >= 2), 'the points the Symmetric ties together are lit in the sketch');
rows().find(r => r.dataset.k === sy.id).click(); await wait(10);
ok(S.pe.focus === null && !rows().some(r => r.classList.contains('on')), 'clicking it again puts the light out');
const dimRow = rows().find(r => sk().cons.find(k => k.id === r.dataset.k).t === 'dx');
dimRow.click(); await wait(10);
ok(S.pe.focus === dimRow.dataset.k && d.querySelector(`#skov .dim.on[data-k="${dimRow.dataset.k}"]`) && S.pe.sel.length === 3, 'clicking the 22 dimension row lights the dimension, the selection stays');
const entRow = [...d.querySelectorAll('#psSelList .lrow')].find(r => r.dataset.sr === 'O');
entRow.click(); await wait(10);
ok(S.pe.focus === 'O' && d.querySelector('#psSelList .lrow[data-sr="O"]').classList.contains('on') && '#' + objs('origin')[0].material.color.getHexString() === '#fab005', 'clicking Origin in Selected Entities lights the origin in the sketch');
click([60, 60]); await wait(10);
ok(S.pe.focus === null && !S.pe.sel.length, 'a click in an empty spot of the sketch clears the selection and puts the light out');
ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
process.exit();
