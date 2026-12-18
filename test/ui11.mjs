// The Part environment's features in the built page, on the real OpenCascade kernel: extrude a sketch,
// sketch on a face picked with the mouse and cut through, fillet an edge picked with the mouse, place a
// counterbored hole by clicking, pattern and mirror, edit an earlier feature (rollback), errors in red,
// save and open .part.json, export STEP and open it as a part.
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
const A = w.__app, S = A.S, K = A.sketch, P = A.part, F = A.partFeat;
const cv = d.querySelector('#stage canvas');
const pe = (type, x, y, o = {}) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); return e; };
function scr3(p) { A.camera.updateMatrixWorld(); const v = A.camera.position.clone().set(...p).project(A.camera); return [(v.x + 1) / 2 * 1000, (1 - v.y) / 2 * 700]; }
function click3(p, o = {}) { const [x, y] = scr3(p); cv.dispatchEvent(pe('pointermove', x, y, { buttons: 0 })); cv.dispatchEvent(pe('pointerdown', x, y, o)); cv.dispatchEvent(pe('pointerup', x, y, { buttons: 0, ...o })); }
const btn = sel => d.querySelector(sel);
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const idle = () => until(() => !S.pe.busy && (!S.pe.dlg || S.pe.prev));
const full = () => S.pe.full;
const setVal = (sel, v) => { const i = d.querySelector(sel); i.value = String(v); i.dispatchEvent(new w.Event('change', { bubbles: true })); };
const setSel = (sel, v) => { const i = d.querySelector(sel); i.value = v; i.dispatchEvent(new w.Event('change', { bubbles: true })); };
const statusOk = () => Object.values(full().status).every(s => s.ok);

// ---- open the Part environment and draw a 100 × 40 profile on the Top plane
d.getElementById('bPart').click();
ok(S.mode === 'part' && d.querySelectorAll('[data-feat]').length === 10, 'the Part ribbon has the ten feature buttons');
ok(['#pOpen', '#pSave', '#pStep'].every(s => btn(s)), 'and Open, Save Part and Export STEP');
await P.sketchSolver();
P.startSketch('XY');
P.skEdit(sk => { K.addRect(sk, [0, 0], [100, 40]); });
ok(P.editing() && S.pe.full === null, 'a part with only a sketch has no body and does not start the kernel');
// Extruded Boss straight from the open sketch, as in SolidWorks
btn('[data-feat="extrude"]').click();
ok(!P.editing() && S.pe.dlg && S.pe.dlg.kind === 'extrude' && S.pe.dlg.f.sketch === 'F1', 'Extruded Boss closes the open sketch and uses it');
ok(/Boss-Extrude/.test(d.querySelector('#pside .pmh').textContent) && d.querySelector('#pside [data-s="end"]'), 'the PropertyManager shows Boss-Extrude with its end condition');
setVal('#pside [data-f="d"]', 20);
await until(() => S.pe.prev && near(S.pe.prev.volume, 80000));
ok(S.pe.prev && near(S.pe.prev.volume, 80000), 'the live preview of a 20 mm extrude is 80000 mm³');
btn('#pmOk').click();
await until(() => full() && full().mesh && !S.pe.busy);
ok(!S.pe.dlg && S.part.feats[1].name === 'Boss-Extrude1' && near(full().volume, 80000), 'OK adds Boss-Extrude1 and the body is 100 × 40 × 20');
ok(d.querySelector('#ptree [data-fi="1"]').textContent.includes('Boss-Extrude1'), 'the tree lists Boss-Extrude1');
ok(/80[ ,.]?000 mm³/.test(d.getElementById('cnt').textContent), 'the status bar shows the volume');

// ---- pick the top face with the mouse and sketch on it
A.camera.position.set(-150, -200, 220); A.controls.target.set(50, 20, 10); A.controls.update();
click3([50, 20, 20]);
ok(S.pe.bsel.length === 1 && S.pe.bsel[0].kind === 'face' && S.pe.bsel[0].info.k === 'plane' && S.pe.plane && near(S.pe.plane.o[2], 20), 'a click on the top face selects it as the plane to sketch on');
btn('#pSketch').click();
await until(() => P.editing());
const fs1 = P.editing();
ok(fs1 && fs1.face && near(fs1.plane.o[2], 20), 'Sketch starts a sketch on the face, which remembers the face');
P.skEdit(sk => { K.addCircle(sk, [50, 20], 5); });
btn('[data-feat="cut"]').click();
setSel('#pside [data-s="end"]', 'through');
await idle(); await sleep(200); await idle();
btn('#pmOk').click();
await until(() => !S.pe.busy && full() && full().volume < 80000);
ok(S.part.feats[3].name === 'Cut-Extrude1' && near(full().volume, 80000 - Math.PI * 25 * 20), 'a Through All cut from the face makes a Ø10 hole through the plate');

// ---- fillet an edge picked with the mouse
btn('[data-feat="fillet"]').click();
ok(S.pe.dlg && S.pe.dlg.pick === 'refs' && d.querySelector('#pside .pbox.on'), 'Fillet opens with its selection box active');
await idle();
const edge = S.pe.base.mesh.edges.find(e => e.k === 'line' && near(e.m[2], 20) && near(e.m[1], 0));
click3(edge.m);
ok(S.pe.dlg.f.refs.length === 1 && S.pe.dlg.f.refs[0].k === 'line' && near(S.pe.dlg.f.refs[0].m[1], 0), 'a click on the front top edge picks it');
setVal('#pside [data-f="r"]', 4);
await until(() => S.pe.prev && S.pe.prev.volume < full().volume);
ok(S.pe.prev && near(S.pe.prev.volume, full().volume - (16 - Math.PI * 4) * 100, 1e-3), 'the preview removes a R4 round along the 100 mm edge');
btn('#pmOk').click();
await until(() => !S.pe.busy && S.part.feats.length === 5 && full().status.F5);
ok(S.part.feats[4].name === 'Fillet1' && statusOk(), 'Fillet1 is added and builds');

// ---- Hole Wizard: counterbored, placed by clicking the top face
btn('[data-feat="hole"]').click();
ok(S.pe.dlg.pick === 'pts', 'Hole Wizard asks for a click on a flat face');
await idle();
click3([15, 10, 20]);
ok(S.pe.dlg.f.face && S.pe.dlg.f.pts.length === 1 && near(S.pe.dlg.f.pts[0][0], 15, 0.02), 'a click on the top face places a hole there');
setSel('#pside [data-s="type"]', 'cbore');
ok(d.querySelector('#pside [data-f="cbDia"]'), 'Counterbore shows its diameter and depth');
setVal('#pside [data-f="dia"]', 6); setVal('#pside [data-f="cbDia"]', 10); setVal('#pside [data-f="cbDepth"]', 4); setVal('#pside [data-f="depth"]', 12); setVal('#pside [data-f="tip"]', 0);
const xs = d.querySelector('#pside [data-pt="0:0"]'); xs.value = '15'; xs.dispatchEvent(new w.Event('change', { bubbles: true }));
const ys = d.querySelector('#pside [data-pt="0:1"]'); ys.value = '10'; ys.dispatchEvent(new w.Event('change', { bubbles: true }));
await sleep(200); await idle();
const vBefore = full().volume;
btn('#pmOk').click();
await until(() => !S.pe.busy && full().volume < vBefore - 1);
ok(near(full().volume, vBefore - Math.PI * 25 * 4 - Math.PI * 9 * 8, 1e-3), 'the counterbored hole (Ø6 × 12 deep, Ø10 × 4 counterbore) removes the right volume');

// ---- linear pattern of the hole, then mirror the whole body about the Right plane
btn('[data-feat="lpattern"]').click();
ok(S.pe.dlg.f.feats.join() === 'F6' && d.querySelector('#pside [data-feat-pick="F6"]').checked, 'Linear Pattern starts with the last hole checked');
setVal('#pside [data-f="d"]', 30); setVal('#pside [data-f="n"]', 3);
await sleep(200); await idle();
const v2 = full().volume;
btn('#pmOk').click();
await until(() => !S.pe.busy && full().volume < v2 - 1);
ok(near(full().volume, v2 - 2 * (Math.PI * 25 * 4 + Math.PI * 9 * 8), 1e-3) && statusOk(), 'LPattern1 adds two more holes 30 mm apart');
btn('[data-feat="mirror"]').click();
d.querySelector('#pside [data-feat-pick="F7"]').checked = false; d.querySelector('#pside [data-feat-pick="F7"]').dispatchEvent(new w.Event('change', { bubbles: true }));
setSel('#pside [data-s="plane:mode"]', 'YZ');
await sleep(200); await idle();
const v3 = full().volume;
btn('#pmOk').click();
await until(() => !S.pe.busy && full().volume > v3 + 1);
ok(near(full().volume, 2 * v3, 1e-3) && near(full().bbox[0][0], -100), 'Mirror1 with no feature checked mirrors the whole body to x = -100');

// ---- edit an earlier feature: the tree rolls back, and the later features follow the change
d.querySelector('#ptree [data-fi="1"]').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }));
ok(S.pe.dlg && S.pe.dlg.fi === 1 && d.querySelectorAll('#ptree .fi.roll').length === S.part.feats.length - 2, 'double-clicking Boss-Extrude1 edits it and greys the features after it');
await idle();
setVal('#pside [data-f="d"]', 30);
await sleep(200); await idle();
btn('#pmOk').click();
await until(() => !S.pe.busy && full().bbox && near(full().bbox[1][2], 30));
ok(near(full().bbox[1][2], 30) && statusOk(), 'the plate grows to 30 mm and every later feature still builds');
ok(near(S.part.feats[2].plane.o[2], 30), 'the sketch on the top face followed it up to z = 30');
ok(d.querySelectorAll('#ptree .fi.warn').length >= 1, 'features whose faces or edges moved carry a warning sign');

// ---- an impossible fillet shows in red and OK is refused
d.querySelector('#ptree [data-fi="4"]').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }));
await idle();
setVal('#pside [data-f="r"]', 100);
await until(() => S.pe.dlg && S.pe.dlg.err);
ok(S.pe.dlg.err && d.querySelector('#pside .perr') && /smaller radius/.test(d.querySelector('#pside .perr').textContent), 'a 100 mm fillet shows its error in red in the PropertyManager');
btn('#pmOk').click();
ok(S.pe.dlg, 'OK is refused while the feature fails');
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
ok(!S.pe.dlg && S.part.feats[4].r === 4, 'Esc cancels and the fillet keeps R4');

// ---- undo, save, export STEP, open
const nFeat = S.part.feats.length, vNow = full().volume;
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
await until(() => !S.pe.busy && full() && !near(full().volume, vNow));
ok(near(full().bbox[1][2], 20), 'Ctrl+Z takes back the depth change');
w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
await until(() => !S.pe.busy && near(full().volume, vNow));
ok(S.part.feats.length === nFeat && near(full().volume, vNow), 'Ctrl+Y brings it back');
saved.length = 0;
btn('#pSave').click();
const partText = saved.length ? await saved[0].text() : '';
const partDoc = partText ? JSON.parse(partText) : null;
ok(partDoc && partDoc.kind === 'part' && partDoc.feats.length === nFeat, 'Save Part writes the .part.json with every feature');
saved.length = 0;
btn('#pStep').click();
await until(() => saved.length);
const stepText = saved.length ? await saved[0].text() : '';
ok(/^ISO-10303-21/.test(stepText), 'Export STEP writes a STEP file');
ok(F.openPartFile('plate.step', stepText), 'a STEP file opens as a part');
await until(() => !S.pe.busy && full() && S.part.feats[0].t === 'import');
ok(S.part.feats.length === 1 && S.part.feats[0].t === 'import' && near(full().volume, vNow, 1e-3) && S.part.name === 'plate', 'it is one imported body of the same volume, named after the file');
ok(F.openPartFile('plate.part.json', partText), 'the .part.json opens again');
await until(() => !S.pe.busy && full() && S.part.feats.length === nFeat);
ok(near(full().volume, vNow, 1e-6) && d.querySelector('#ptree').textContent.includes('Mirror1'), 'with its features and the same body');
ok(!F.openPartFile('notes.json', '{"a":1}'), 'a JSON file that is not a part is refused');

// ---- close and reopen: the part comes back from the browser and rebuilds
btn('#bPartClose').click();
ok(S.mode !== 'part', 'Back to Line closes the Part environment');
d.getElementById('bPart').click();
await until(() => !S.pe.busy && full() && full().mesh);
ok(S.part.feats.length === nFeat && near(full().volume, vNow, 1e-6), 'reopening rebuilds the same part');
ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
cw.stop();
w.close(); process.exit(process.exitCode || 0);
