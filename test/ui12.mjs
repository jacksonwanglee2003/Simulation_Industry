// The Assembly environment in the built page, on the real OpenCascade kernel: insert the part open in the
// Part environment (fixed) and a .part.json pin, mate the pin into the plate's hole on real B-rep faces
// (one picked with the mouse), count the free degrees of freedom, save .asm.json with its parts, export a
// STEP assembly, open both again and insert a multi-body STEP as one part per body.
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

// ---- a plate with a Ø20 hole in the Part environment, kept there as the current part
const sk = K.newSketch(); K.addRect(sk, [0, 0], [100, 60]); K.addCircle(sk, [50, 30], 10);
P.openPart({ app: 'vsim3d', kind: 'part', v: 1, name: 'Plate', n: 2, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: 20 }] });
P.closePart();
ok(S.mode === 'line' && vis(btn('#bAsm')) && !vis(btn('#bAsmIns')), 'the line has an Assembly button; Insert Part shows only in the Assembly environment');

// ---- open the Assembly environment
btn('#bAsm').click();
ok(S.mode === 'design' && S.design.env === 'asm' && d.body.classList.contains('asm'), 'Assembly opens its own environment');
ok(vis(btn('.atag')) && !vis(btn('.dsgtag.comp-only')) && vis(btn('#bAsmIns')) && vis(btn('#bAsmStep')) && !vis(btn('#bDsgSave')), 'it shows the Assembly tag, Insert Part and Export STEP, and no Save to Library');
ok(!vis(btn('#mm')), 'the Simulation group is hidden: an assembly has no motion');
ok(d.querySelector('#libList [data-acur]') && d.querySelector('#libList [data-acur]').textContent.includes('Plate') && d.querySelector('#libList [data-afile]'), 'the left panel offers the Part environment\'s Plate and a file');
ok(/How to build an assembly/.test(d.getElementById('pane').textContent), 'the Properties panel explains how to build an assembly');

// ---- insert the plate from the Part environment (Insert Part menu)
btn('#bAsmIns').click();
const insBtn = [...d.querySelectorAll('#mbox .mf button')].find(b => /Insert Plate/.test(b.textContent));
ok(insBtn, 'Insert Part asks: the Plate from the Part environment, or a file');
insBtn.click();
await until(() => S.doc.items.length === 1 && built());
const plate = S.doc.items[0];
ok(plate && plate.type === 'cad' && plate.name === 'Plate' && plate.fixed, 'the plate comes in as a part from the kernel, fixed as the first part');
ok(S.dof[plate.id] && S.dof[plate.id].fixed && /Fixed/.test(d.getElementById('pane').textContent + ''), 'its degrees of freedom read Fixed');
const pm = meshOf(plate.id);
ok(pm && pm.userData.cad.faces.length === 7, 'its mesh carries the 7 B-rep faces of the plate');

// ---- insert a pin from a .part.json file
const pk = K.newSketch(); K.addCircle(pk, [0, 0], 10);
const pin = { app: 'vsim3d', kind: 'part', v: 1, name: 'Pin', n: 2, feats: [{ id: 'F1', t: 'sketch', name: 'Sketch1', plane: 'XY', sk: pk }, { id: 'F2', t: 'extrude', name: 'Boss-Extrude1', sketch: 'F1', end: 'blind', d: 60 }] };
const fi = btn('#fAsmIns');
Object.defineProperty(fi, 'files', { configurable: true, value: [{ name: 'pin.part.json', text: async () => JSON.stringify(pin) }] });
fi.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length === 2 && built());
const pinIt = S.doc.items[1];
ok(pinIt && pinIt.name === 'Pin' && !pinIt.fixed && wpos(pinIt.id)[0] > 100, 'the pin from pin.part.json is inserted beside the plate, free');
ok(S.dof[pinIt.id] && S.dof[pinIt.id].n === 6, 'the pin has all 6 degrees of freedom free');
ok([...d.querySelectorAll('#libList [data-asrc]')].length === 2, 'the left panel lists both parts for another copy');

// ---- Mate: the plate's top face picked with the mouse, then concentric and coincident on real faces
A.camera.position.set(50, -150, 250); A.controls.target.set(70, 30, 10); A.controls.update();
A.openMate();
click3([20, 10, 20]);
ok(S.mate && S.mate.a && S.mate.a.id === plate.id && S.mate.a.k === 'plane' && near(S.mate.a.n[2], 1) && near(S.mate.a.p[2], 20), 'in Mate, a click on the plate\'s top face picks that B-rep plane');
A.mateCancel();
const hole = pickOn(plate.id, f => f.k === 'axis'), shaft = pickOn(pinIt.id, f => f.k === 'axis');
ok(hole && hole.k === 'axis' && near(hole.p[0], 50) && near(hole.p[1], 30) && shaft && shaft.k === 'axis', 'the hole and the pin\'s round face give their axes');
A.openMate(); A.mateClick(shaft); A.mateClick(hole);
ok(S.mate.t === 'conc', 'two axes default to Concentric');
A.mateOK(); A.mateCancel();
await until(() => S.dof[pinIt.id] && S.dof[pinIt.id].n === 2);
ok(S.dof[pinIt.id].n === 2, 'Concentric leaves the pin 2 degrees of freedom: slide and turn on the axis');
const pb = pickOn(pinIt.id, f => f.k === 'plane' && f.n[2] < -0.9), plb = pickOn(plate.id, f => f.k === 'plane' && f.n[2] < -0.9);
A.openMate(); A.mateClick(pb); A.mateClick(plb); A.mateOK(); A.mateCancel();
await until(() => S.dof[pinIt.id] && S.dof[pinIt.id].n === 1);
const D = S.dof[pinIt.id], pp = wpos(pinIt.id);
ok(D.n === 1 && D.free[0].k === 'rot', 'Coincident bottoms leave one free rotation about the pin axis');
ok(near(pp[0], 50, 1e-3) && near(pp[1], 30, 1e-3) && Math.abs(pp[2]) < 1e-3, 'the pin now stands in the hole: its axis at (50, 30) and its bottom on the plate\'s bottom');
A.select(pinIt.id);
ok(/1 of 6 degrees of freedom/.test(d.getElementById('pane').textContent) && !d.querySelector('#pane [data-pa^="adddrv"]'), 'the pin\'s panel lists the free rotation, with no motion buttons in the Assembly');
ok(/Pin/.test(d.getElementById('pane').textContent) && /pin\.part\.json/.test(d.getElementById('pane').textContent), 'and shows the part file it came from');

// ---- save .asm.json and export a STEP assembly
const n0 = saved.length;
btn('#bSave').click();
const asmText = await (await file(n0 + 1)).text(), asmO = JSON.parse(asmText);
ok(asmO.kind === 'assembly' && asmO.items.length === 2 && asmO.mates.length === 2 && Object.keys(asmO.parts).length === 2, 'Save writes an .asm.json with 2 parts, 2 mates and both part files');
ok(Object.values(asmO.parts).some(p => p.file === 'pin.part.json' && p.kind === 'part'), 'each part keeps the file it refers to');
btn('#bAsmStep').click();
const stepText = await (await file(n0 + 2)).text();
ok(/ISO-10303-21/.test(stepText) && /Plate/.test(stepText) && /Pin/.test(stepText), 'Export STEP writes one STEP file with the named Plate and Pin');

// ---- undo, a new assembly, and opening the .asm.json with nothing cached
btn('#bUndo').click();
ok(S.doc.mates.length === 1, 'Undo takes back the last mate');
btn('#bNew').click();
ok(S.design.env === 'asm' && !S.doc.items.length, 'New starts an empty assembly');
A.cadSrc.SRC.clear(); A.cadReg.MESH.clear();
const fo = btn('#fAsm');
Object.defineProperty(fo, 'files', { configurable: true, value: [{ name: 'plate-pin.asm.json', text: async () => asmText }] });
btn('#bOpen').click();
fo.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length === 2 && built());
ok(S.doc.items.length === 2 && S.doc.mates.length === 2 && built(), 'Open rebuilds the assembly from the .asm.json alone');
ok(S.dof[S.doc.items[1].id].n === 1, 'the pin is still under defined by one rotation');

// ---- a STEP with two bodies comes in as two parts
btn('#bNew').click();
Object.defineProperty(fi, 'files', { configurable: true, value: [{ name: 'plate-pin.step', text: async () => stepText }] });
fi.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length === 2 && built());
ok(S.doc.items.length === 2 && S.doc.items[0].fixed && !S.doc.items[1].fixed && S.doc.items.map(i => i.name).join() === 'Plate,Pin', 'a STEP assembly with two parts is inserted as two components named as in the file, the first fixed');
const vols = S.doc.items.map(i => A.cadReg.bodiesOf(i.src)[i.body].volume).sort((a, b) => a - b);
ok(near(vols[0], Math.PI * 100 * 60, 1e-3) && near(vols[1], 100 * 60 * 20 - Math.PI * 100 * 20, 1e-3), 'their volumes are the pin and the plate');

// ---- refusals
const fiBad = [{ name: 'notes.json', text: async () => '{"hello":1}' }];
Object.defineProperty(fi, 'files', { configurable: true, value: fiBad }); fi.dispatchEvent(new w.Event('change'));
await sleep(100);
ok(S.doc.items.length === 2 && /Insert Components takes/.test(d.getElementById('toast').textContent), 'a JSON that is not a part is refused');

// ---- close and come back; the Component Designer is untouched
btn('#bDsgClose').click();
ok(S.mode === 'line' && !d.body.classList.contains('asm'), 'Back to Line leaves the Assembly');
btn('#bAsm').click();
await until(() => S.doc.items.length === 2 && built());
ok(S.design.env === 'asm' && S.doc.items.length === 2, 'Assembly opens again on the last assembly');
btn('#bDsgClose').click();
btn('#bComp').click();
ok(S.design.env === 'comp' && !d.body.classList.contains('asm') && vis(btn('#bDsgSave')) && vis(btn('#bAsmIns')) && !vis(btn('#bAsmStep')) && !vis(btn('#bAsmLib')), 'the Component Designer still opens as before');
btn('#bDsgClose').click();

ok(!errs.length, 'no errors in the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
cw.stop();
w.close(); process.exit(process.exitCode || 0);
